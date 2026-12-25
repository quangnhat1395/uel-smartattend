# ============================================================================
#  UEL SmartAttend - Local LAN Server for Windows PowerShell (5.1+)
#  Serves the web app and relays QR check-ins between student phones and the
#  teacher's browser. No Internet and no external modules required.
#
#  Run:  powershell -NoProfile -ExecutionPolicy Bypass -File server.ps1
#        (or double-click Chay-App-Diem-Danh.bat)
# ============================================================================
param(
    [int]$Port = 8080,
    [switch]$NoBrowser,
    # Where class list + settings are kept. The .exe passes %LOCALAPPDATA%\UEL-SmartAttend
    # so data survives app updates; running server.ps1 directly keeps them next to it.
    [string]$DataDir = ""
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

$RootDir = $PSScriptRoot
if (-not $RootDir) { $RootDir = (Get-Location).Path }
$RootFull = [System.IO.Path]::GetFullPath($RootDir).TrimEnd('\')
if (-not $DataDir) { $DataDir = $RootFull }
if (-not (Test-Path -LiteralPath $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
$DataFull = [System.IO.Path]::GetFullPath($DataDir).TrimEnd('\')

# ---------------------------------------------------------------------------
# Detect the LAN IPv4 address that phones on the same Wi-Fi can reach.
# ---------------------------------------------------------------------------
function Test-PrivateIp([string]$Ip) {
    if ($Ip -match '^10\.') { return $true }
    if ($Ip -match '^192\.168\.') { return $true }
    if ($Ip -match '^172\.(1[6-9]|2[0-9]|3[01])\.') { return $true }
    return $false
}

function Get-LanIp {
    try {
        $config = Get-NetIPConfiguration -ErrorAction Stop |
            Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up' } |
            Select-Object -First 1
        if ($config) {
            $addr = @($config.IPv4Address) | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' } | Select-Object -First 1
            if ($addr -and $addr.IPAddress) { return [string]$addr.IPAddress }
        }
    } catch { }

    # Fallback when CIM/network cmdlets are unavailable: ask DNS for this PC's IPv4.
    $candidates = @()
    try {
        $candidates = @([System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
            Where-Object { $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork } |
            ForEach-Object { $_.IPAddressToString } |
            Where-Object { $_ -notmatch '^(127\.|169\.254\.)' })
    } catch { }
    if ($candidates.Count -gt 0) {
        $private = $candidates | Where-Object { Test-PrivateIp $_ }
        $pool = if ($private) { $private } else { $candidates }
        $notGatewayLike = $pool | Where-Object { $_ -notmatch '\.1$' }
        if ($notGatewayLike) { return [string]($notGatewayLike | Select-Object -First 1) }
        return [string]($pool | Select-Object -First 1)
    }

    # Last resort: parse ipconfig output.
    try {
        $line = (ipconfig | Select-String -Pattern 'IPv4' | Select-Object -First 1).Line
        $match = [regex]::Match($line, '(\d{1,3}\.){3}\d{1,3}')
        if ($match.Success -and $match.Value -notmatch '^(127\.|169\.254\.)') { return $match.Value }
    } catch { }

    return "localhost"
}

$LanIp = Get-LanIp

# ---------------------------------------------------------------------------
# Bind a port (8080, then 8088, then 8090 if busy)
# ---------------------------------------------------------------------------
$Listener = $null
foreach ($candidate in @($Port, ($Port + 8), ($Port + 10))) {
    try {
        $tryListener = New-Object System.Net.Sockets.TcpListener -ArgumentList ([System.Net.IPAddress]::Any), $candidate
        $tryListener.Start()
        $Listener = $tryListener
        $Port = $candidate
        break
    } catch {
        $Listener = $null
    }
}
if (-not $Listener) {
    Write-Host "Khong mo duoc cong 8080/8088/8090. Hay tat ung dung khac dang dung cong roi thu lai." -ForegroundColor Red
    exit 1
}

$LanUrl = "http://${LanIp}:${Port}"
$LocalUrl = "http://localhost:${Port}"

# ---------------------------------------------------------------------------
# Internet access (optional) so students can use 4G / any network instead of
# the teacher's Wi-Fi. Two free tunnel services, no account needed:
#   1. Cloudflare quick tunnel (cloudflared.exe, bundled in the .exe)
#   2. Pinggy, through the ssh.exe built into Windows (fallback when Cloudflare
#      fails; free tunnels last 60 minutes, so they are renewed before that)
# Tunnel traffic is forwarded to a separate loopback-only port, so the server
# always knows a request came from the Internet - even when the tunnel service
# adds no header and the connection looks local.
# ---------------------------------------------------------------------------
$TunnelListener = New-Object System.Net.Sockets.TcpListener -ArgumentList ([System.Net.IPAddress]::Loopback), 0
$TunnelListener.Start()
$TunnelPort = ([System.Net.IPEndPoint]$TunnelListener.LocalEndpoint).Port
$InstanceId = [guid]::NewGuid().ToString("N")
try {
    [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor [System.Net.SecurityProtocolType]::Tls12
} catch { }

$PublicUrl = ""          # verified address: the only one put in the QR code
$CandidateUrl = ""       # address printed by the tunnel tool, not verified yet
$TunnelProvider = "cloudflare"
$TunnelIssue = ""        # last problem, as a code the teacher page translates
$TunnelProcess = $null
$TunnelLog = ""
$TunnelErrLog = ""
# One PID file per port: a second copy of the app (on another port) must never stop this one's tunnel.
$TunnelPidFile = Join-Path $DataFull ("tunnel-{0}.pid" -f $Port)

function Find-Cloudflared {
    $candidates = @(
        (Join-Path $RootFull "tools\cloudflared.exe"),
        (Join-Path $RootFull "cloudflared.exe"),
        "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe",
        "$env:ProgramFiles\cloudflared\cloudflared.exe"
    )
    foreach ($c in $candidates) {
        if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) { return $c }
    }
    $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function Find-Ssh {
    $c = Join-Path $env:SystemRoot "System32\OpenSSH\ssh.exe"
    if (Test-Path -LiteralPath $c -PathType Leaf) { return $c }
    $cmd = Get-Command ssh -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    return $null
}

function Test-ProviderAvailable([string]$Provider) {
    if ($Provider -eq "pinggy") { return [bool](Find-Ssh) }
    return [bool](Find-Cloudflared)
}

function Get-OtherProvider([string]$Provider) {
    if ($Provider -eq "pinggy") { return "cloudflare" }
    return "pinggy"
}

function Get-ProviderLabel([string]$Provider) {
    if ($Provider -eq "pinggy") { return "Pinggy" }
    return "Cloudflare"
}

function Stop-OldTunnel {
    # A tunnel left over from a previous run (window closed with X) would keep running.
    if (Test-Path -LiteralPath $TunnelPidFile) {
        try {
            foreach ($line in @(Get-Content -LiteralPath $TunnelPidFile)) {
                $oldPid = 0
                if (-not [int]::TryParse(([string]$line).Trim(), [ref]$oldPid)) { continue }
                $old = Get-CimInstance Win32_Process -Filter ("ProcessId={0}" -f $oldPid) -ErrorAction SilentlyContinue
                # Only stop it if it really is one of our tunnels (the PID may have been reused).
                if ($old -and $old.CommandLine -match '(cloudflared.*tunnel|pinggy\.io)') {
                    try { Stop-Process -Id $oldPid -Force -ErrorAction Stop } catch { }
                }
            }
        } catch { }
        Remove-Item -LiteralPath $TunnelPidFile -Force -ErrorAction SilentlyContinue
    }
}

function Reset-TunnelCheck([bool]$KeepPublicUrl = $false) {
    $script:CandidateUrl = ""
    if (-not $KeepPublicUrl) { $script:PublicUrl = "" }
    $script:CheckPhase = ""
    $script:CheckRequest = $null
    $script:CheckAsync = $null
    $script:CheckFailures = 0
}

# Pinggy's free tunnel asks for an empty password: this helper answers it.
function Get-EmptyAskPass {
    $f = Join-Path $DataFull "empty-pass.cmd"
    if (-not (Test-Path -LiteralPath $f)) {
        try { [System.IO.File]::WriteAllText($f, "@echo.`r`n", (New-Object System.Text.ASCIIEncoding)) } catch { }
    }
    return $f
}

# -Rotate: open a new tunnel while the current one keeps serving; the QR code
# switches only once the new address is verified, the old one closes later.
function Start-Tunnel([switch]$Rotate) {
    if (-not (Test-ProviderAvailable $script:TunnelProvider)) {
        $other = Get-OtherProvider $script:TunnelProvider
        if (-not (Test-ProviderAvailable $other)) { return $false }
        $script:TunnelProvider = $other
    }
    if ($Rotate) {
        Stop-RetiringTunnel
        $script:RetiringProcess = $script:TunnelProcess
        $script:RetiringProvider = $script:RotateFromProvider
        $script:RetiringStartedAt = $script:TunnelStartedAt
        $script:RetiringLog = $script:TunnelLog
        $script:RetireAt = [DateTime]::MaxValue
    } else {
        $script:RotateFromProvider = ""

        Stop-OldTunnel
    }
    Reset-TunnelCheck ([bool]$Rotate)
    # New log file each start: the previous process may still hold the old one for a moment.
    $logDir = Join-Path $DataFull "logs"
    if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
    Get-ChildItem -LiteralPath $logDir -Filter "tunnel-*.log" -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-3) } |
        Remove-Item -Force -ErrorAction SilentlyContinue
    $stamp = [DateTime]::Now.Ticks
    $script:TunnelLog = Join-Path $logDir ("tunnel-{0}.log" -f $stamp)
    $script:TunnelErrLog = ""
    $target = "127.0.0.1:$TunnelPort"
    try {
        if ($script:TunnelProvider -eq "pinggy") {
            $script:TunnelErrLog = Join-Path $logDir ("tunnel-{0}.err.log" -f $stamp)
            $knownHosts = Join-Path $DataFull "known_hosts"
            $sshArgs = @("-T", "-p", "443",
                "-o", "StrictHostKeyChecking=accept-new",
                "-o", ('"UserKnownHostsFile={0}"' -f $knownHosts),
                "-o", "PubkeyAuthentication=no",
                "-o", "ServerAliveInterval=15",
                "-o", "ServerAliveCountMax=3",
                "-o", "ExitOnForwardFailure=yes",
                "-R", "0:$target",
                "a.pinggy.io")
            $oldAskPass = $env:SSH_ASKPASS
            $oldAskReq = $env:SSH_ASKPASS_REQUIRE
            $env:SSH_ASKPASS = Get-EmptyAskPass
            $env:SSH_ASKPASS_REQUIRE = "force"
            try {
                $script:TunnelProcess = Start-Process -FilePath (Find-Ssh) -ArgumentList $sshArgs `
                    -RedirectStandardOutput $script:TunnelLog -RedirectStandardError $script:TunnelErrLog `
                    -WindowStyle Hidden -PassThru
            } finally {
                $env:SSH_ASKPASS = $oldAskPass
                $env:SSH_ASKPASS_REQUIRE = $oldAskReq
            }
        } else {
            $cfArgs = @("tunnel", "--no-autoupdate", "--url", "http://$target")
            if ($script:TestBreakCloudflare -gt 0) {
                # Test knob only: an address is issued but never connects (like a Cloudflare outage).
                $script:TestBreakCloudflare--
                $cfArgs = @("tunnel", "--no-autoupdate", "--edge", "127.0.0.1:9", "--url", "http://$target")
            }
            $script:TunnelProcess = Start-Process -FilePath (Find-Cloudflared) `
                -ArgumentList $cfArgs `
                -RedirectStandardError $script:TunnelLog -WindowStyle Hidden -PassThru
        }
        try {
            $ids = @($script:TunnelProcess.Id)
            if ($script:RetiringProcess) { $ids += $script:RetiringProcess.Id }
            Set-Content -LiteralPath $TunnelPidFile -Value ($ids -join "`r`n")
        } catch { }
        $script:TunnelStartedAt = [DateTime]::Now
        $script:TunnelLogPos = 0
        $script:TunnelErrorSince = [DateTime]::MinValue
        return $true
    } catch {
        Write-Host (" [!] Khong chay duoc {0}: {1}" -f (Get-ProviderLabel $script:TunnelProvider), $_.Exception.Message) -ForegroundColor DarkYellow
        return $false
    }
}

function Read-SharedText([string]$Path) {
    if (-not $Path -or -not (Test-Path -LiteralPath $Path)) { return "" }
    try {
        $fs = New-Object System.IO.FileStream -ArgumentList $Path, ([System.IO.FileMode]::Open), ([System.IO.FileAccess]::Read), ([System.IO.FileShare]::ReadWrite)
        $reader = New-Object System.IO.StreamReader -ArgumentList $fs
        $text = $reader.ReadToEnd()
        $reader.Close()
        return $text
    } catch { return "" }
}

# Reads the newest https address the tunnel tool printed. A renewed Pinggy tunnel prints
# a new address; a new address is checked again before it goes into the QR code.
function Update-CandidateUrl {
    if (-not $script:TunnelProcess) { return }
    $text = Read-SharedText $script:TunnelLog
    if ($script:TunnelProvider -eq "pinggy") {
        $ms = [regex]::Matches($text, 'https://[a-z0-9-]+\.free\.pinggy\.net')
        if ($ms.Count -eq 0) { $ms = [regex]::Matches($text, 'https://[a-z0-9-]+\.[a-z0-9.-]*pinggy[a-z0-9.-]*\.(link|net|io)') }
    } else {
        $ms = [regex]::Matches($text, 'https://[a-z0-9-]+\.trycloudflare\.com')
    }
    if ($ms.Count -eq 0) { return }
    $url = $ms[$ms.Count - 1].Value
    if ($url -ne $script:CandidateUrl) {
        # PublicUrl (the QR address) is left alone: it changes only once the new address is verified.
        $script:CandidateUrl = $url
        $script:CheckRequest = $null
        $script:CheckAsync = $null
        $script:CheckFailures = 0
        $script:CheckPhaseStart = [DateTime]::Now
        if ($script:TunnelProvider -eq "cloudflare") {
            # Ask Cloudflare's DNS directly first, so Windows never caches a "not found" answer.
            $script:CheckPhase = "dns"
            $script:CheckNext = [DateTime]::Now.AddSeconds(4)
        } else {
            $script:CheckPhase = "http"
            $script:CheckNext = [DateTime]::Now.AddSeconds(2)
        }
    }
}

# 4G mode (Internet tunnel) on/off, chosen by the teacher and remembered between runs.
$SettingsFile = Join-Path $DataFull "settings.json"
$TunnelEnabled = $true
if (Test-Path -LiteralPath $SettingsFile) {
    try {
        $savedSettings = [System.IO.File]::ReadAllText($SettingsFile, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
        if ($null -ne $savedSettings.tunnelEnabled) { $TunnelEnabled = [bool]$savedSettings.tunnelEnabled }
    } catch { }
}

function Save-Settings {
    try {
        $json = ConvertTo-Json -InputObject ([ordered]@{ tunnelEnabled = $script:TunnelEnabled }) -Compress
        [System.IO.File]::WriteAllText($SettingsFile, $json, (New-Object System.Text.UTF8Encoding -ArgumentList $false))
    } catch { }
}

$RetiringProcess = $null
$RetireAt = [DateTime]::MaxValue

function Stop-RetiringTunnel {
    if ($script:RetiringProcess) {
        try { Stop-Process -Id $script:RetiringProcess.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    $script:RetiringProcess = $null
    $script:RetireAt = [DateTime]::MaxValue
}

function Stop-Tunnel {
    if ($script:TunnelProcess) {
        try { Stop-Process -Id $script:TunnelProcess.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    Stop-RetiringTunnel
    $script:TunnelProcess = $null
    $script:TunnelStarted = $false
    Reset-TunnelCheck
    Remove-Item -LiteralPath $TunnelPidFile -Force -ErrorAction SilentlyContinue
}

function Get-TunnelStatus {
    if (-not $script:TunnelEnabled) { return "off" }
    if ($script:PublicUrl) {
        if ($script:TunnelErrorSince -ne [DateTime]::MinValue -and ([DateTime]::Now - $script:TunnelErrorSince).TotalSeconds -ge 10) { return "reconnecting" }
        return "ready"
    }
    if ($script:TunnelStarted) {
        if ($script:TunnelProcess -and $script:TunnelProcess.HasExited) { return "error" }
        if ($script:CandidateUrl) { return "checking" }
        return "starting"
    }
    if (-not (Test-ProviderAvailable "cloudflare") -and -not (Test-ProviderAvailable "pinggy")) { return "missing" }
    return "error"
}

# ---------------------------------------------------------------------------
# Address check, without blocking the server: requests are started with
# BeginGetResponse and looked at again on the next watchdog pass.
# ---------------------------------------------------------------------------
$CheckPhase = ""
$CheckPhaseStart = [DateTime]::MinValue
$CheckNext = [DateTime]::MinValue
$CheckRequest = $null
$CheckAsync = $null
$CheckStartedAt = [DateTime]::MinValue
$CheckFailures = 0
$QuickExits = 0
$RotateAfter = [DateTime]::MinValue
$RotateMinutes = 54
# While Pinggy is the fallback, try Cloudflare again this often and go back to it when it works.
$CloudflareRetryMinutes = 5
if ($env:UEL_CLOUDFLARE_RETRY_MINUTES -match '^\d+(\.\d+)?$') { $CloudflareRetryMinutes = [double]$env:UEL_CLOUDFLARE_RETRY_MINUTES }
$NextCloudflareRetry = [DateTime]::MaxValue
# Test knob: the first N Cloudflare starts get an address that never connects.
$TestBreakCloudflare = 0
if ($env:UEL_TEST_BREAK_CLOUDFLARE -match '^\d+$') { $TestBreakCloudflare = [int]$env:UEL_TEST_BREAK_CLOUDFLARE }
# Rotation: the working tunnel keeps serving while a new one ("Rotate") is checked.
# RetiringProvider/StartedAt let a failed rotation put the old tunnel back exactly as it was.
$RotateFromProvider = ""
$RetiringProvider = ""
$RetiringStartedAt = [DateTime]::MinValue
$RetiringLog = ""
# Test knob: renew sooner (e.g. UEL_TUNNEL_ROTATE_MINUTES=1) to check the renewal without waiting an hour.
if ($env:UEL_TUNNEL_ROTATE_MINUTES -match '^\d+(\.\d+)?$') { $RotateMinutes = [double]$env:UEL_TUNNEL_ROTATE_MINUTES }

function Start-CheckRequest([string]$Url, [string]$Accept) {
    $req = [System.Net.HttpWebRequest]::Create($Url)
    $req.Method = "GET"
    $req.UserAgent = "UEL-SmartAttend"
    $req.Accept = $Accept
    $req.AllowAutoRedirect = $false
    $script:CheckRequest = $req
    $script:CheckAsync = $req.BeginGetResponse($null, $null)
    $script:CheckStartedAt = [DateTime]::Now
}

# Returns $null while still running, otherwise @{ Status = <int>; Body = <string> } (Status 0 = network error).
function Receive-CheckRequest {
    if (-not $script:CheckAsync) { return @{ Status = 0; Body = "" } }
    if (-not $script:CheckAsync.IsCompleted) {
        if (([DateTime]::Now - $script:CheckStartedAt).TotalSeconds -lt 12) { return $null }
        try { $script:CheckRequest.Abort() } catch { }
    }
    $result = @{ Status = 0; Body = "" }
    $resp = $null
    try {
        $resp = $script:CheckRequest.EndGetResponse($script:CheckAsync)
    } catch [System.Net.WebException] {
        $resp = $_.Exception.Response
    } catch { }
    if ($resp) {
        try {
            $result.Status = [int]$resp.StatusCode
            $reader = New-Object System.IO.StreamReader -ArgumentList $resp.GetResponseStream()
            $result.Body = $reader.ReadToEnd()
            $reader.Close()
        } catch { }
        try { $resp.Close() } catch { }
    }
    $script:CheckRequest = $null
    $script:CheckAsync = $null
    return $result
}

function Switch-TunnelProvider([string]$Reason, [string]$Issue) {
    $script:TunnelIssue = $Issue
    $from = $script:TunnelProvider
    $to = Get-OtherProvider $from
    if (Test-ProviderAvailable $to) { $script:TunnelProvider = $to }
    if ($script:TunnelProvider -eq "pinggy") {
        $script:NextCloudflareRetry = [DateTime]::Now.AddMinutes($script:CloudflareRetryMinutes)
    } else {
        $script:NextCloudflareRetry = [DateTime]::MaxValue
    }
    Write-Host (" [!] {0}: {1}. Chuyen sang {2}..." -f (Get-ProviderLabel $from), $Reason, (Get-ProviderLabel $script:TunnelProvider)) -ForegroundColor DarkYellow
    Stop-Tunnel
    $script:TunnelLastRestart = [DateTime]::Now
    $script:TunnelStarted = Start-Tunnel
}

# The service behind the address in the QR code (during a rotation: the old one).
function Get-ServingProvider {
    if ((Test-RotationPending) -and $script:RetiringProvider) { return $script:RetiringProvider }
    return $script:TunnelProvider
}

# A new tunnel is being checked while the previous, working one still serves.
function Test-RotationPending {
    return [bool]($script:RetiringProcess -and $script:PublicUrl -and $script:RetireAt -eq [DateTime]::MaxValue)
}

# The new tunnel failed: stop it and put the working one back as it was.
function Undo-Rotation([string]$Reason) {
    $now = [DateTime]::Now
    $tried = $script:TunnelProvider
    if (-not $script:RetiringProcess) {
        # The new tunnel never started: the working one is still TunnelProcess.
        if ($script:RotateFromProvider) { $script:TunnelProvider = $script:RotateFromProvider }
        $script:RetiringLog = $script:TunnelLog
    } else {
        if ($script:TunnelProcess -and $script:TunnelProcess.Id -ne $script:RetiringProcess.Id) {
            try { Stop-Process -Id $script:TunnelProcess.Id -Force -ErrorAction SilentlyContinue } catch { }
        }
        $script:TunnelProcess = $script:RetiringProcess
        $script:TunnelProvider = $script:RetiringProvider
        $script:TunnelStartedAt = $script:RetiringStartedAt
    }
    $script:RotateFromProvider = ""
    $script:RetiringProcess = $null
    $script:RetireAt = [DateTime]::MaxValue
    $script:CandidateUrl = $script:PublicUrl
    $script:CheckPhase = "ok"
    $script:CheckFailures = 0
    $script:CheckNext = $now.AddSeconds(30)
    $script:TunnelErrLog = ""
    if ($script:TunnelProvider -eq "pinggy") {
        $script:TunnelErrLog = [System.IO.Path]::ChangeExtension($script:RetiringLog, ".err.log")
    }
    $script:TunnelLog = $script:RetiringLog
    $script:TunnelLogPos = 0
    try { Set-Content -LiteralPath $TunnelPidFile -Value $script:TunnelProcess.Id } catch { }
    if ($tried -eq "cloudflare" -and $script:TunnelProvider -eq "pinggy") {
        $script:NextCloudflareRetry = $now.AddMinutes($script:CloudflareRetryMinutes)
        Write-Host (" [!] Cloudflare van loi ({0}). Tiep tuc dung Pinggy, thu lai sau {1} phut." -f $Reason, $script:CloudflareRetryMinutes) -ForegroundColor DarkYellow
    } else {
        $script:RotateAfter = $now.AddMinutes(1)
        Write-Host (" [!] Gia han duong ham {0} chua duoc ({1}), thu lai sau 1 phut..." -f (Get-ProviderLabel $script:TunnelProvider), $Reason) -ForegroundColor DarkYellow
    }
}

function Invoke-TunnelCheck {
    if (-not $script:CandidateUrl -or -not $script:CheckPhase) { return }
    $now = [DateTime]::Now

    if ($script:CheckAsync) {
        $r = Receive-CheckRequest
        if ($null -eq $r) { return }
        if ($script:CheckPhase -eq "dns") {
            $published = $false
            try { $published = (($r.Body | ConvertFrom-Json).Answer | Measure-Object).Count -gt 0 } catch { }
            if ($published) {
                $script:CheckPhase = "http"
                $script:CheckPhaseStart = $now
                $script:CheckNext = $now.AddSeconds(1)
                return
            }
        } else {
            $ours = $r.Status -eq 200 -and $r.Body -match $script:InstanceId
            if ($ours) {
                $script:CheckFailures = 0
                if ($script:CheckPhase -ne "ok") {
                    $script:CheckPhase = "ok"
                    $script:PublicUrl = $script:CandidateUrl
                    # Students who opened the old address keep it for their fill time: close it in 3 minutes.
                    if ($script:RetiringProcess) { $script:RetireAt = $now.AddMinutes(3) }
                    if ($script:TunnelProvider -eq "cloudflare") { $script:NextCloudflareRetry = [DateTime]::MaxValue }
                    $script:TunnelIssue = ""
                    $script:QuickExits = 0
                    Write-Host (" - Dia chi Internet da san sang ({0}): {1}" -f (Get-ProviderLabel $script:TunnelProvider), $script:PublicUrl) -ForegroundColor Green
                }
                $script:CheckNext = $now.AddSeconds(60)
                return
            }
            if ($script:CheckPhase -eq "ok") {
                # Was working: three failed checks in a row (about 3 minutes) = gone.
                $script:CheckFailures++
                if ($script:CheckFailures -ge 3) {
                    Restart-Tunnel "dia chi Internet khong con mo duoc"
                    return
                }
                $script:CheckNext = $now.AddSeconds(20)
                return
            }
        }
        # dns / http phase: not working yet.
        $limit = 75
        if (($now - $script:CheckPhaseStart).TotalSeconds -ge $limit -and (Test-RotationPending)) {
            Undo-Rotation "dia chi moi khong mo duoc tu Internet"
            return
        }
        if (($now - $script:CheckPhaseStart).TotalSeconds -ge $limit) {
            if ($script:CheckPhase -eq "dns") {
                Switch-TunnelProvider "dia chi khong co tren DNS sau $limit giay" "dns"
            } else {
                Switch-TunnelProvider "dia chi khong mo duoc tu Internet" "unreachable"
            }
            return
        }
        $script:CheckNext = $now.AddSeconds(6)
        return
    }

    if ($now -lt $script:CheckNext) { return }
    try {
        if ($script:CheckPhase -eq "dns") {
            $hostName = ([Uri]$script:CandidateUrl).Host
            Start-CheckRequest ("https://cloudflare-dns.com/dns-query?type=A&name={0}" -f $hostName) "application/dns-json"
        } else {
            Start-CheckRequest ($script:CandidateUrl + "/api/ping") "application/json"
        }
    } catch {
        $script:CheckNext = $now.AddSeconds(6)
    }
}

# ---------------------------------------------------------------------------
# Tunnel watchdog. When the PC loses Internet for a minute (weak school Wi-Fi,
# laptop sleep, switching networks) Cloudflare deletes the quick tunnel and
# cloudflared keeps retrying "Tunnel not found" forever. Restart it so a new
# address is issued; the teacher page then puts the new address in the QR.
# ---------------------------------------------------------------------------
$TunnelStartedAt = [DateTime]::MinValue
$TunnelLogPos = 0
$TunnelLastCheck = [DateTime]::MinValue
$TunnelLastRestart = [DateTime]::MinValue
$TunnelErrorSince = [DateTime]::MinValue
$LanLastCheck = [DateTime]::Now

function Restart-Tunnel([string]$Reason) {
    Write-Host (" [!] Duong ham Internet bi ngat ({0}) - dang mo lai..." -f $Reason) -ForegroundColor DarkYellow
    Stop-Tunnel
    $script:TunnelLastRestart = [DateTime]::Now
    $script:TunnelStarted = Start-Tunnel
}

function Invoke-TunnelWatchdog {
    $now = [DateTime]::Now
    if ($script:TunnelEnabled -and $script:TunnelStarted) { Invoke-TunnelCheck }
    if (($now - $script:TunnelLastCheck).TotalSeconds -lt 3) { return }
    $script:TunnelLastCheck = $now

    # Network changed (new Wi-Fi): refresh the LAN address shown to the teacher.
    if (($now - $script:LanLastCheck).TotalSeconds -ge 30) {
        $script:LanLastCheck = $now
        try {
            $ip = Get-LanIp
            if ($ip -and $ip -ne $script:LanIp) {
                $script:LanIp = $ip
                $script:LanUrl = "http://${ip}:$($script:Port)"
                Write-Host (" - Mang da doi, dia chi LAN moi: {0}" -f $script:LanUrl) -ForegroundColor Gray
            }
        } catch { }
    }

    if (-not $script:TunnelEnabled) { return }
    if ($script:RetiringProcess -and $now -ge $script:RetireAt) { Stop-RetiringTunnel }

    # A new tunnel is being checked next to the working one: if it dies or never gets an
    # address, drop it and keep the working one. Nothing else may restart tunnels meanwhile.
    if (Test-RotationPending) {
        if ($script:RetiringProcess.HasExited) {
            # The working one died first: carry on with the new one as a normal start.
            $script:RetiringProcess = $null
            $script:RetireAt = [DateTime]::MaxValue
            $script:PublicUrl = ""
            return
        }
        if ($script:TunnelProcess.HasExited) { Undo-Rotation "chuong trinh duong ham da thoat"; return }
        Update-CandidateUrl
        if (-not $script:CandidateUrl -and ($now - $script:TunnelStartedAt).TotalSeconds -ge 45) {
            Undo-Rotation "khong lay duoc dia chi"
        }
        return
    }

    $working = $script:TunnelStarted -and $script:PublicUrl -and -not $script:RetiringProcess -and
        $script:TunnelProcess -and -not $script:TunnelProcess.HasExited
    if ($working -and $script:TunnelProvider -eq "pinggy") {
        $age = ($now - $script:TunnelStartedAt).TotalMinutes
        # Cloudflare is faster and shows no warning page: go back to it once it works again.
        # (Not just before a Pinggy renewal is due, so a failed try cannot delay the renewal.)
        if ($now -ge $script:NextCloudflareRetry -and (Test-ProviderAvailable "cloudflare") -and
            $age -lt ($script:RotateMinutes - 3)) {
            Write-Host " - Thu lai Cloudflare (Pinggy van chay trong luc thu)..." -ForegroundColor Gray
            $script:NextCloudflareRetry = [DateTime]::MaxValue
            $script:RotateFromProvider = "pinggy"
            $script:TunnelProvider = "cloudflare"
            if (-not (Start-Tunnel -Rotate)) { Undo-Rotation "khong chay duoc cloudflared" }
            return
        }
        # Free Pinggy tunnels end after 60 minutes: renew at about 54 minutes, with overlap.
        if ($age -ge $script:RotateMinutes -and $now -ge $script:RotateAfter) {
            Write-Host " - Gia han duong ham Pinggy (moi duong ham mien phi dung 60 phut)..." -ForegroundColor Gray
            $script:RotateFromProvider = "pinggy"
            if (-not (Start-Tunnel -Rotate)) { Undo-Rotation "khong chay duoc ssh" }
            return
        }
    }
    $sinceRestart = ($now - $script:TunnelLastRestart).TotalSeconds
    if (-not $script:TunnelStarted -or -not $script:TunnelProcess) {
        if ($sinceRestart -ge 20 -and ((Test-ProviderAvailable "cloudflare") -or (Test-ProviderAvailable "pinggy"))) { Restart-Tunnel "chua chay" }
        return
    }
    if ($script:TunnelProcess.HasExited) {
        if ($sinceRestart -ge 10) {
            # Exits right after starting, again and again: try the other service.
            if (($now - $script:TunnelStartedAt).TotalSeconds -lt 30) { $script:QuickExits++ } else { $script:QuickExits = 0 }
            if ($script:QuickExits -ge 3) {
                $script:QuickExits = 0
                Switch-TunnelProvider "chuong trinh duong ham tat ngay sau khi mo" "exited"
            } else {
                Restart-Tunnel ("{0} da thoat" -f (Get-ProviderLabel $script:TunnelProvider))
            }
        }
        return
    }

    Update-CandidateUrl
    if ($script:TunnelProvider -eq "cloudflare") {
        # Read only the log lines written since the last check.
        $newText = ""
        try {
            if (Test-Path -LiteralPath $script:TunnelLog) {
                $fs = New-Object System.IO.FileStream -ArgumentList $script:TunnelLog, ([System.IO.FileMode]::Open), ([System.IO.FileAccess]::Read), ([System.IO.FileShare]::ReadWrite)
                if ($fs.Length -lt $script:TunnelLogPos) { $script:TunnelLogPos = 0 }
                [void]$fs.Seek($script:TunnelLogPos, [System.IO.SeekOrigin]::Begin)
                $reader = New-Object System.IO.StreamReader -ArgumentList $fs
                $newText = $reader.ReadToEnd()
                $script:TunnelLogPos = $fs.Length
                $reader.Close()
            }
        } catch { }

        if ($newText) {
            $lastOk = $newText.LastIndexOf("Registered tunnel connection")
            $lastBad = [Math]::Max($newText.LastIndexOf("Tunnel not found"), $newText.LastIndexOf("Unauthorized"))
            if ($lastBad -gt $lastOk) {
                # Tunnel deleted by Cloudflare: it never comes back, restart right away.
                if ($sinceRestart -ge 10) { Restart-Tunnel "Cloudflare da xoa duong ham" }
                return
            }
            $lastErr = [Math]::Max($newText.LastIndexOf(" ERR "), $newText.LastIndexOf("Retrying connection"))
            if ($lastOk -gt $lastErr -and $lastOk -ge 0) {
                $script:TunnelErrorSince = [DateTime]::MinValue
            } elseif ($lastErr -ge 0 -and $script:TunnelErrorSince -eq [DateTime]::MinValue) {
                $script:TunnelErrorSince = $now
            }
        }
        if ($script:TunnelErrorSince -ne [DateTime]::MinValue -and ($now - $script:TunnelErrorSince).TotalSeconds -ge 120 -and $sinceRestart -ge 60) {
            Restart-Tunnel "mat ket noi qua lau"
            return
        }
    }

    # No address printed after 45 s: start over with the other service.
    if (-not $script:CandidateUrl -and ($now - $script:TunnelStartedAt).TotalSeconds -ge 45 -and $sinceRestart -ge 45) {
        Switch-TunnelProvider "khong lay duoc dia chi" "noaddress"
    }
}

$TunnelStarted = $false
if ($TunnelEnabled) { $TunnelStarted = Start-Tunnel }
if ($TunnelStarted) {
    Write-Host (" - Dang mo duong ham Internet ({0})..." -f (Get-ProviderLabel $TunnelProvider)) -ForegroundColor Gray
}

# ---------------------------------------------------------------------------
# Shared state (kept in memory + persisted so a server restart does not lose it)
# ---------------------------------------------------------------------------
$ServerVersion = 9
$StateFile = Join-Path $DataFull "_server-state.json"
$StateJson = ""
$StateUpdatedAt = 0
$PendingCheckins = New-Object System.Collections.ArrayList

function Get-StateClassCount([string]$Json) {
    if ([string]::IsNullOrEmpty($Json)) { return 0 }
    try {
        $parsed = $Json | ConvertFrom-Json
        if ($parsed.classes) { return @($parsed.classes).Count }
    } catch { }
    return 0
}

if (Test-Path -LiteralPath $StateFile) {
    try {
        $savedState = [System.IO.File]::ReadAllText($StateFile, [System.Text.Encoding]::UTF8)
        $savedObj = $savedState | ConvertFrom-Json
        if ($savedObj.classes -and @($savedObj.classes).Count -gt 0) {
            $StateJson = $savedState
            if ($savedObj.updatedAt) { $StateUpdatedAt = [double]$savedObj.updatedAt }
            Write-Host (" - Da nap lai danh sach lop da luu ({0} lop)." -f @($savedObj.classes).Count) -ForegroundColor Gray
        }
    } catch {
        $StateJson = ""
        $StateUpdatedAt = 0
    }
}

# ---------------------------------------------------------------------------
# Backups of the teacher's attendance results. The results live in the browser;
# the teacher page posts a full copy here after changes. Old copies are kept, so
# a damaged or emptied browser store can never overwrite the last good copy.
# File name: diemdanh-<yyyyMMdd>-<HHmm, 10-minute step>-r<number of records>.json
# ---------------------------------------------------------------------------
$BackupDir = Join-Path $DataFull "backups"
$BackupPattern = '^diemdanh-(\d{8})-(\d{4})-r(\d+)\.json$'

function Get-BackupList {
    $list = @()
    if (Test-Path -LiteralPath $BackupDir) {
        foreach ($f in @(Get-ChildItem -LiteralPath $BackupDir -Filter "diemdanh-*.json" -File)) {
            if ($f.Name -match $BackupPattern) {
                $list += [pscustomobject]@{
                    name = $f.Name
                    day = $Matches[1]
                    slot = $Matches[2]
                    records = [int]$Matches[3]
                    savedAt = $f.LastWriteTime.ToString("dd/MM/yyyy HH:mm")
                    time = $f.LastWriteTimeUtc
                }
            }
        }
    }
    return ,@($list | Sort-Object time -Descending)
}

function Save-Backup([string]$Json, [int]$Records) {
    if (-not (Test-Path -LiteralPath $BackupDir)) { New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null }
    $now = Get-Date
    $day = $now.ToString("yyyyMMdd")
    $slot = $now.ToString("HH") + ([int][Math]::Floor($now.Minute / 10)).ToString() + "0"
    $path = Join-Path $BackupDir ("diemdanh-{0}-{1}-r{2}.json" -f $day, $slot, $Records)
    $encoding = New-Object System.Text.UTF8Encoding -ArgumentList $false
    [System.IO.File]::WriteAllText("$path.tmp", $Json, $encoding)
    Move-Item -LiteralPath "$path.tmp" -Destination $path -Force

    $all = Get-BackupList
    # During a class the count grows every few seconds: in one 10-minute step only a
    # copy with FEWER records than this one is replaced. A drop never deletes anything.
    foreach ($b in $all) {
        if ($b.day -eq $day -and $b.slot -eq $slot -and $b.records -lt $Records) {
            Remove-Item -LiteralPath (Join-Path $BackupDir $b.name) -Force -ErrorAction SilentlyContinue
        }
    }
    # Older than 7 days: keep the last copy and the fullest copy of each day.
    $limit = $now.AddDays(-7).ToString("yyyyMMdd")
    foreach ($g in @($all | Where-Object { $_.day -lt $limit } | Group-Object day)) {
        $last = @($g.Group | Sort-Object time -Descending)[0].name
        $full = @($g.Group | Sort-Object records -Descending)[0].name
        foreach ($b in $g.Group) {
            if ($b.name -ne $last -and $b.name -ne $full) {
                Remove-Item -LiteralPath (Join-Path $BackupDir $b.name) -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

function Save-StateToDisk {
    try {
        $encoding = New-Object System.Text.UTF8Encoding -ArgumentList $false
        $tempFile = "$StateFile.tmp"
        [System.IO.File]::WriteAllText($tempFile, $StateJson, $encoding)
        Move-Item -LiteralPath $tempFile -Destination $StateFile -Force
    } catch { }
}

# ---------------------------------------------------------------------------
# HTTP helpers
# ---------------------------------------------------------------------------
function Get-StatusText([int]$Code) {
    switch ($Code) {
        200 { "OK" }
        204 { "No Content" }
        400 { "Bad Request" }
        403 { "Forbidden" }
        404 { "Not Found" }
        405 { "Method Not Allowed" }
        413 { "Payload Too Large" }
        500 { "Internal Server Error" }
        default { "OK" }
    }
}

function Send-HttpResponse {
    param(
        $Stream,
        [int]$StatusCode,
        [string]$ContentType,
        [byte[]]$BodyBytes,
        [string]$CacheControl = "",
        [bool]$Gzip = $false
    )
    $statusText = Get-StatusText $StatusCode
    $cacheLines = "Cache-Control: no-store, no-cache, must-revalidate`r`nPragma: no-cache`r`n"
    if ($CacheControl) { $cacheLines = "Cache-Control: $CacheControl`r`n" }
    $encodingLine = ""
    if ($Gzip) { $encodingLine = "Content-Encoding: gzip`r`nVary: Accept-Encoding`r`n" }
    $header = "HTTP/1.1 $StatusCode $statusText`r`n" +
              "Content-Type: $ContentType`r`n" +
              "Content-Length: $($BodyBytes.Length)`r`n" +
              $cacheLines + $encodingLine +
              "Access-Control-Allow-Origin: *`r`n" +
              "Connection: close`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($BodyBytes.Length -gt 0) {
        $Stream.Write($BodyBytes, 0, $BodyBytes.Length)
    }
    $Stream.Flush()
}

function Send-Json {
    param($Stream, [int]$StatusCode, $Object)
    $json = ConvertTo-Json -InputObject $Object -Depth 12 -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    Send-HttpResponse -Stream $Stream -StatusCode $StatusCode -ContentType "application/json; charset=utf-8" -BodyBytes $bytes
}

$RequestAcceptsGzip = $false
$StateGzip = $null
$StateGzipFor = ""

function Send-RawJson {
    param($Stream, [int]$StatusCode, [string]$Json)
    if ([string]::IsNullOrEmpty($Json)) { $Json = "{}" }
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Json)
    if ($script:RequestAcceptsGzip -and $bytes.Length -gt 1024) {
        # The class list is the same for every phone: compress it once per change.
        if ($script:StateGzipFor -ne $Json) {
            $ms = New-Object System.IO.MemoryStream
            $gz = New-Object System.IO.Compression.GZipStream -ArgumentList $ms, ([System.IO.Compression.CompressionMode]::Compress)
            $gz.Write($bytes, 0, $bytes.Length)
            $gz.Close()
            $script:StateGzip = $ms.ToArray()
            $script:StateGzipFor = $Json
        }
        Send-HttpResponse -Stream $Stream -StatusCode $StatusCode -ContentType "application/json; charset=utf-8" -BodyBytes $script:StateGzip -Gzip $true
        return
    }
    Send-HttpResponse -Stream $Stream -StatusCode $StatusCode -ContentType "application/json; charset=utf-8" -BodyBytes $bytes
}

function Send-Text {
    param($Stream, [int]$StatusCode, [string]$Text)
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
    Send-HttpResponse -Stream $Stream -StatusCode $StatusCode -ContentType "text/plain; charset=utf-8" -BodyBytes $bytes
}

# Read the request as BYTES (not StreamReader) so Vietnamese UTF-8 text is not
# truncated when Content-Length counts bytes but the reader counts characters.
function Read-HttpRequest {
    param($Stream)
    $memory = New-Object System.IO.MemoryStream
    $buffer = New-Object byte[] 8192
    $headerEnd = -1
    $bytes = @()

    while ($headerEnd -lt 0) {
        $read = $Stream.Read($buffer, 0, $buffer.Length)
        if ($read -le 0) { break }
        $memory.Write($buffer, 0, $read)
        $bytes = $memory.ToArray()
        if ($bytes.Length -gt 65536) { throw "Request headers too large" }
        for ($i = 3; $i -lt $bytes.Length; $i++) {
            if ($bytes[$i - 3] -eq 13 -and $bytes[$i - 2] -eq 10 -and $bytes[$i - 1] -eq 13 -and $bytes[$i] -eq 10) {
                $headerEnd = $i - 3
                break
            }
        }
    }
    if ($headerEnd -lt 0) { return $null }

    $headerText = [System.Text.Encoding]::ASCII.GetString($bytes, 0, $headerEnd)
    $lines = $headerText -split "`r`n"
    if ($lines.Length -lt 1) { return $null }
    $parts = $lines[0] -split ' '
    if ($parts.Length -lt 2) { return $null }

    $method = $parts[0].ToUpperInvariant()
    $rawUrl = $parts[1]
    $contentLength = 0
    $viaTunnel = $false
    $acceptsGzip = $false
    for ($i = 1; $i -lt $lines.Length; $i++) {
        if ($lines[$i] -match '^(?i)Content-Length:\s*(\d+)\s*$') { $contentLength = [int]$Matches[1] }
        if ($lines[$i] -match '^(?i)Accept-Encoding:.*\bgzip\b') { $acceptsGzip = $true }
        # cloudflared adds these headers: the request came from the Internet, not this PC/LAN.
        if ($lines[$i] -match '^(?i)(Cf-Connecting-Ip|Cf-Ray|X-Forwarded-For):') { $viaTunnel = $true }
    }

    $bodyStart = $headerEnd + 4
    $needed = $bodyStart + $contentLength
    while ($bytes.Length -lt $needed) {
        $read = $Stream.Read($buffer, 0, $buffer.Length)
        if ($read -le 0) { break }
        $memory.Write($buffer, 0, $read)
        $bytes = $memory.ToArray()
    }

    $body = ""
    if ($contentLength -gt 0 -and $bytes.Length -gt $bodyStart) {
        $available = [Math]::Min($contentLength, $bytes.Length - $bodyStart)
        $body = [System.Text.Encoding]::UTF8.GetString($bytes, $bodyStart, $available)
    }

    $pathOnly = ($rawUrl -split '\?')[0]
    $query = ""
    $question = $rawUrl.IndexOf('?')
    if ($question -ge 0) { $query = $rawUrl.Substring($question + 1) }

    return [pscustomobject]@{
        Method = $method
        RawUrl = $rawUrl
        Path   = $pathOnly
        Query  = $query
        Body   = $body
        ViaTunnel = $viaTunnel
        AcceptsGzip = $acceptsGzip
    }
}

function Get-MimeType([string]$FilePath) {
    switch ([System.IO.Path]::GetExtension($FilePath).ToLowerInvariant()) {
        ".html" { "text/html; charset=utf-8" }
        ".htm"  { "text/html; charset=utf-8" }
        ".css"  { "text/css; charset=utf-8" }
        ".js"   { "application/javascript; charset=utf-8" }
        ".mjs"  { "application/javascript; charset=utf-8" }
        ".json" { "application/json; charset=utf-8" }
        ".csv"  { "text/csv; charset=utf-8" }
        ".txt"  { "text/plain; charset=utf-8" }
        ".svg"  { "image/svg+xml" }
        ".png"  { "image/png" }
        ".jpg"  { "image/jpeg" }
        ".jpeg" { "image/jpeg" }
        ".gif"  { "image/gif" }
        ".ico"  { "image/x-icon" }
        ".woff" { "font/woff" }
        ".woff2" { "font/woff2" }
        default { "application/octet-stream" }
    }
}

# Compressed copies of the app files, made once per file version. Phones on slow
# 4G (and free tunnels) then download about a quarter of the bytes.
$GzipCache = @{}

function Get-GzipBytes([string]$FullPath, [byte[]]$Bytes) {
    $stamp = [System.IO.File]::GetLastWriteTimeUtc($FullPath).Ticks
    $cached = $GzipCache[$FullPath]
    if ($cached -and $cached.Stamp -eq $stamp) { return $cached.Bytes }
    $ms = New-Object System.IO.MemoryStream
    $gz = New-Object System.IO.Compression.GZipStream -ArgumentList $ms, ([System.IO.Compression.CompressionMode]::Compress)
    $gz.Write($Bytes, 0, $Bytes.Length)
    $gz.Close()
    $out = $ms.ToArray()
    $GzipCache[$FullPath] = @{ Stamp = $stamp; Bytes = $out }
    return $out
}

function Send-StaticFile {
    param($Stream, [string]$UrlPath, [bool]$ViaTunnel = $false, [bool]$AcceptsGzip = $false)
    if ([string]::IsNullOrEmpty($UrlPath) -or $UrlPath -eq "/") { $UrlPath = "/index.html" }
    $decoded = $UrlPath
    try { $decoded = [System.Uri]::UnescapeDataString($UrlPath) } catch { }
    if ($decoded -match '\0') { Send-Text $Stream 400 "Bad request"; return }

    $relative = $decoded.TrimStart('/').Replace('/', '\')
    $fullPath = [System.IO.Path]::GetFullPath((Join-Path $RootFull $relative))
    $rootPrefix = $RootFull + '\'
    if (-not ($fullPath.Equals($RootFull, [System.StringComparison]::OrdinalIgnoreCase) -or
              $fullPath.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase))) {
        Send-Text $Stream 403 "Forbidden"
        return
    }
    if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
        Send-Text $Stream 404 "404 Not Found"
        return
    }
    $extension = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
    if ($ViaTunnel) {
        # From the Internet only the app itself is served: files in the app folder
        # (not sub-folders such as Others\ or tests\) with web-page extensions.
        $parent = [System.IO.Path]::GetDirectoryName($fullPath).TrimEnd('\')
        $allowed = @(".html", ".js", ".css", ".png", ".svg", ".ico")
        if (-not $parent.Equals($RootFull, [System.StringComparison]::OrdinalIgnoreCase) -or
            ($allowed -notcontains $extension)) {
            Send-Text $Stream 404 "404 Not Found"
            return
        }
    }
    if ($fullPath.StartsWith($rootPrefix + "Others\", [System.StringComparison]::OrdinalIgnoreCase) -or
        $fullPath.StartsWith($BackupDir + "\", [System.StringComparison]::OrdinalIgnoreCase)) {
        Send-Text $Stream 404 "404 Not Found"
        return
    }
    if ($extension -eq ".ps1" -or $extension -eq ".bat" -or $extension -eq ".cmd" -or $extension -eq ".log" -or
        [System.IO.Path]::GetFileName($fullPath) -eq "_server-state.json" -or
        [System.IO.Path]::GetFileName($fullPath) -eq "settings.json") {
        Send-Text $Stream 403 "Forbidden"
        return
    }
    try {
        $bytes = [System.IO.File]::ReadAllBytes($fullPath)
        # Scripts, styles and images may be kept by the phone for 10 minutes (a QR rescan
        # then loads almost nothing); pages themselves are always fetched fresh.
        $cache = ""
        if (@(".js", ".css", ".png", ".svg", ".ico") -contains $extension) { $cache = "public, max-age=600" }
        $useGzip = $AcceptsGzip -and (@(".html", ".js", ".css", ".svg", ".json", ".md", ".csv") -contains $extension) -and $bytes.Length -gt 1024
        if ($useGzip) { $bytes = Get-GzipBytes $fullPath $bytes }
        Send-HttpResponse -Stream $Stream -StatusCode 200 -ContentType (Get-MimeType $fullPath) -BodyBytes $bytes -CacheControl $cache -Gzip $useGzip
    } catch {
        Send-Text $Stream 500 "Cannot read file"
    }
}

# ---------------------------------------------------------------------------
# Startup banner
# ---------------------------------------------------------------------------
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "   UEL SMARTATTEND - QR ATTENDANCE SERVER (LAN)                 " -ForegroundColor Green
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host " - Teacher page (PC) : $LocalUrl" -ForegroundColor Yellow
Write-Host " - LAN address       : $LanUrl (cung Wi-Fi)" -ForegroundColor Green
if (-not $TunnelEnabled) {
    Write-Host " - Che do 4G dang TAT: sinh vien phai cung Wi-Fi. Bat lai trong Cai dat tren trang giang vien." -ForegroundColor DarkYellow
} elseif ($TunnelStarted) {
    Write-Host " - Internet address  : dang mo va kiem tra, trang giang vien se tu cap nhat." -ForegroundColor DarkYellow
    Write-Host "   Khi san sang, sinh vien dung 4G hay Wi-Fi nao cung diem danh duoc." -ForegroundColor Gray
} else {
    Write-Host " [!] Khong mo duoc duong ham Internet: sinh vien phai cung Wi-Fi voi may nay." -ForegroundColor DarkYellow
}
Write-Host " - Keep this window open. Press Ctrl + C to stop the server." -ForegroundColor Gray
if ($LanIp -eq "localhost") {
    Write-Host " [!] Khong tim thay IP LAN. Dien thoai se khong ket noi duoc." -ForegroundColor DarkYellow
}
Write-Host "================================================================" -ForegroundColor Cyan

if (-not $NoBrowser) {
    Start-Process $LocalUrl
}

# ---------------------------------------------------------------------------
# Main request loop
# ---------------------------------------------------------------------------
try {
while ($true) {
    $fromTunnelPort = $false
    if ($Listener.Pending()) {
        $client = $Listener.AcceptTcpClient()
    } elseif ($TunnelListener.Pending()) {
        # Everything on this port was forwarded by the Internet tunnel.
        $client = $TunnelListener.AcceptTcpClient()
        $fromTunnelPort = $true
    } else {
        try { Invoke-TunnelWatchdog } catch { }
        Start-Sleep -Milliseconds 30
        continue
    }
    $stream = $null
    try {
        $stream = $client.GetStream()
        $stream.ReadTimeout = 10000
        $stream.WriteTimeout = 10000

        $request = Read-HttpRequest $stream
        if ($null -eq $request) { continue }
        $fromThisPc = $false
        try {
            $remoteIp = $client.Client.RemoteEndPoint.Address
            # Loopback, or the PC's own LAN address (teacher opened http://<LAN-IP>:port on this PC).
            $fromThisPc = [System.Net.IPAddress]::IsLoopback($remoteIp) -or $remoteIp.Equals($client.Client.LocalEndPoint.Address)
        } catch { }
        if ($fromTunnelPort) { $fromThisPc = $false }

        $method = $request.Method
        $path = $request.Path
        $body = $request.Body
        $viaTunnel = [bool]$request.ViaTunnel -or $fromTunnelPort
        $RequestAcceptsGzip = [bool]$request.AcceptsGzip

        # Only the teacher's own PC may change the class list or collect check-ins:
        # never through the Internet tunnel, never from a student's phone on the same Wi-Fi.
        $teacherOnly = ($path -eq "/api/state" -and $method -eq "POST") -or ($path -eq "/api/checkins-poll") -or
            ($path -like "/api/backup*")
        if ($teacherOnly -and ($viaTunnel -or -not $fromThisPc)) {
            Send-Json $stream 403 ([ordered]@{ ok = $false; message = "Forbidden" })
            continue
        }

        if ($path -eq "/api/tunnel" -and $method -eq "POST") {
            # Only the teacher's own browser on this PC may switch 4G mode.
            if ($viaTunnel -or -not $fromThisPc) {
                Send-Json $stream 403 ([ordered]@{ ok = $false; message = "Forbidden" })
                continue
            }
            $wantOn = $false
            try { $wantOn = [bool](($body | ConvertFrom-Json).enabled) } catch { }
            $TunnelEnabled = $wantOn
            Save-Settings
            if ($wantOn) {
                if ((Get-TunnelStatus) -ne "ready") {
                    # Switching off and on = "try again", starting with Cloudflare.
                    $TunnelProvider = "cloudflare"
                    $TunnelIssue = ""
                    $TunnelLastRestart = [DateTime]::Now
                    Stop-Tunnel
                    $TunnelStarted = Start-Tunnel
                }
            } else {
                Stop-Tunnel
            }
            Send-Json $stream 200 ([ordered]@{ ok = $true; tunnelEnabled = $TunnelEnabled; tunnel = (Get-TunnelStatus); publicUrl = $PublicUrl })
            continue
        }

        if ($path -eq "/api/ping") {
            # Used by the server itself to check that its Internet address reaches it.
            Send-Json $stream 200 ([ordered]@{ ok = $true; instance = $InstanceId })
            continue
        }

        if ($path -eq "/api/info") {
            Send-Json $stream 200 ([ordered]@{
                ok = $true
                version = $ServerVersion
                lanUrl = $LanUrl
                publicUrl = $PublicUrl
                tunnelEnabled = $TunnelEnabled
                tunnel = (Get-TunnelStatus)
                tunnelProvider = (Get-ProviderLabel (Get-ServingProvider))
                tunnelIssue = $TunnelIssue
                candidateUrl = $CandidateUrl
                isTeacherPc = ($fromThisPc -and -not $viaTunnel)
                localUrl = $LocalUrl
                port = $Port
                stateClasses = (Get-StateClassCount $StateJson)
                stateUpdatedAt = $StateUpdatedAt
                serverTime = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
            })
        }
        elseif ($path -eq "/api/state" -and $method -eq "GET") {
            if ($StateJson) {
                Send-RawJson $stream 200 $StateJson
            } else {
                Send-Json $stream 200 ([ordered]@{
                    version = $ServerVersion
                    classes = @()
                    qrRotateSec = 5
                    qrFillSec = 45
                    allowUnknownCheckin = $false
                })
            }
        }
        elseif ($path -eq "/api/state" -and $method -eq "POST") {
            if ($body.Length -gt 8000000) {
                Send-Json $stream 413 ([ordered]@{ ok = $false; message = "State too large" })
            } else {
                try {
                    $obj = $body | ConvertFrom-Json
                    $incomingUpdated = 0
                    if ($obj.updatedAt) { $incomingUpdated = [double]$obj.updatedAt }
                    $incomingClasses = 0
                    if ($obj.classes) { $incomingClasses = @($obj.classes).Count }

                    if ($StateJson -and $incomingUpdated -le 0) {
                        # Trang cu (khong gui updatedAt) khong duoc phep ghi de du lieu moi.
                        Send-Json $stream 200 ([ordered]@{
                            ok = $true
                            ignored = $true
                            reason = "missing-updatedAt"
                            stateClasses = (Get-StateClassCount $StateJson)
                        })
                    } elseif ($StateJson -and $incomingUpdated -lt $StateUpdatedAt) {
                        # Bo qua goi tin cu (vi du mot tab sinh vien bi cache).
                        Send-Json $stream 200 ([ordered]@{
                            ok = $true
                            ignored = $true
                            reason = "stale"
                            stateClasses = (Get-StateClassCount $StateJson)
                        })
                    } else {
                        $StateJson = $body
                        $StateUpdatedAt = $incomingUpdated
                        Save-StateToDisk
                        Send-Json $stream 200 ([ordered]@{
                            ok = $true
                            ignored = $false
                            length = $StateJson.Length
                            stateClasses = $incomingClasses
                            stateUpdatedAt = $StateUpdatedAt
                        })
                    }
                } catch {
                    Send-Json $stream 200 ([ordered]@{ ok = $false; message = "Invalid JSON" })
                }
            }
        }
        elseif ($path -eq "/api/backups" -and $method -eq "GET") {
            $items = @(Get-BackupList | ForEach-Object { $_ } | Select-Object -First 200 | ForEach-Object {
                [ordered]@{ name = $_.name; savedAt = $_.savedAt; records = $_.records }
            })
            Send-Json $stream 200 ([ordered]@{ ok = $true; folder = $BackupDir; items = $items })
        }
        elseif ($path -eq "/api/backup" -and $method -eq "GET") {
            $name = ""
            if ($request.Query -match '(?:^|&)name=([^&]+)') { $name = $Matches[1] }
            $file = Join-Path $BackupDir $name
            if ($name -match $BackupPattern -and (Test-Path -LiteralPath $file -PathType Leaf)) {
                Send-RawJson $stream 200 ([System.IO.File]::ReadAllText($file, [System.Text.Encoding]::UTF8))
            } else {
                Send-Json $stream 404 ([ordered]@{ ok = $false; message = "Not found" })
            }
        }
        elseif ($path -eq "/api/backup" -and $method -eq "POST") {
            $records = 0
            if ($request.Query -match '(?:^|&)records=(\d{1,8})(?:&|$)') { $records = [int]$Matches[1] }
            if ($records -le 0 -or $body.Length -gt 20000000 -or -not $body.StartsWith("{") -or -not $body.EndsWith("}")) {
                Send-Json $stream 400 ([ordered]@{ ok = $false; message = "Bad backup" })
            } else {
                try {
                    Save-Backup $body $records
                    Send-Json $stream 200 ([ordered]@{ ok = $true })
                } catch {
                    Send-Json $stream 500 ([ordered]@{ ok = $false; message = "Cannot write backup" })
                }
            }
        }
        elseif ($path -eq "/api/checkin" -and $method -eq "POST") {
            try {
                $obj = $body | ConvertFrom-Json
                if (-not $obj.mssvRaw -or -not $obj.fullNameRaw) {
                    Send-Json $stream 200 ([ordered]@{ ok = $false; message = "Thieu MSSV hoac ho ten" })
                } else {
                    $now = Get-Date
                    $item = [pscustomobject]@{
                        id = [guid]::NewGuid().ToString("N")
                        classId = [string]$obj.classId
                        sessionId = [string]$obj.sessionId
                        mssvRaw = [string]$obj.mssvRaw
                        fullNameRaw = [string]$obj.fullNameRaw
                        status = [string]$obj.status
                        note = [string]$obj.note
                        bonus = [string]$obj.bonus
                        token = [string]$obj.token
                        allowUnknown = [bool]$obj.allowUnknown
                        slot = [long]$obj.slot
                        rot = [int]$obj.rot
                        fill = [int]$obj.fill
                        paused = [bool]$obj.paused
                        receivedAt = $now.ToString("HH:mm:ss")
                    }
                    [void]$PendingCheckins.Add($item)
                    Send-Json $stream 200 ([ordered]@{
                        ok = $true
                        student = [ordered]@{ fullName = $item.fullNameRaw; mssv = $item.mssvRaw }
                        record = [ordered]@{ time = $item.receivedAt }
                        serverTime = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
                    })
                }
            } catch {
                Send-Json $stream 200 ([ordered]@{ ok = $false; message = "Du lieu gui len khong hop le" })
            }
        }
        elseif ($path -eq "/api/checkins-poll" -and ($method -eq "GET" -or $method -eq "POST")) {
            $items = @()
            if ($PendingCheckins.Count -gt 0) {
                $items = @($PendingCheckins.ToArray())
                $PendingCheckins.Clear()
            }
            Send-Json $stream 200 ([ordered]@{
                ok = $true
                items = @($items)
                serverTime = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
            })
        }
        else {
            # The teacher page (index.html without ?mode=student) is only for this PC. Phones on
            # 4G or on the same Wi-Fi get a lock page instead - decided here, not in the browser.
            $isPagePath = ($path -eq "/" -or $path -eq "/index.html")
            $isStudentPage = ("&" + $request.Query + "&") -match '&mode=student&'
            if ($isPagePath -and -not $isStudentPage -and ($viaTunnel -or -not $fromThisPc)) {
                Send-StaticFile $stream "/locked.html" $viaTunnel ([bool]$request.AcceptsGzip)
            } else {
                Send-StaticFile $stream $path $viaTunnel ([bool]$request.AcceptsGzip)
            }
        }
    } catch {
        # Keep serving; a broken connection must not kill the server.
        if ($stream) {
            try { Send-Text $stream 500 "Server error" } catch { }
        }
    } finally {
        if ($stream) { try { $stream.Close() } catch { } }
        try { $client.Close() } catch { }
    }
}
} finally {
    try { $Listener.Stop() } catch { }
    try { $TunnelListener.Stop() } catch { }
    Stop-Tunnel
}
