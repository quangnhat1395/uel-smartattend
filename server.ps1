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
# Internet access (optional): Cloudflare quick tunnel so students can use 4G /
# any network instead of the teacher's Wi-Fi. Needs cloudflared.exe, installed
# once with:  winget install --id Cloudflare.cloudflared
# ---------------------------------------------------------------------------
$PublicUrl = ""
$TunnelProcess = $null
$TunnelLog = ""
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

function Stop-OldTunnel {
    # A tunnel left over from a previous run (window closed with X) would keep running.
    if (Test-Path -LiteralPath $TunnelPidFile) {
        try {
            $oldPid = [int](Get-Content -LiteralPath $TunnelPidFile -Raw)
            $old = Get-Process -Id $oldPid -ErrorAction SilentlyContinue
            if ($old -and $old.ProcessName -like "cloudflared*") {
                try { Stop-Process -Id $oldPid -Force -ErrorAction Stop } catch { }
            }
        } catch { }
        Remove-Item -LiteralPath $TunnelPidFile -Force -ErrorAction SilentlyContinue
    }
}

function Start-Tunnel {
    $exe = Find-Cloudflared
    if (-not $exe) { return $false }
    Stop-OldTunnel
    # New log file each start: the previous cloudflared may still hold the old one for a moment.
    $logDir = Join-Path $DataFull "logs"
    if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
    Get-ChildItem -LiteralPath $logDir -Filter "tunnel-*.log" -ErrorAction SilentlyContinue |
        Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-3) } |
        Remove-Item -Force -ErrorAction SilentlyContinue
    $script:TunnelLog = Join-Path $logDir ("tunnel-{0}.log" -f [DateTime]::Now.Ticks)
    try {
        $script:TunnelProcess = Start-Process -FilePath $exe `
            -ArgumentList @("tunnel", "--no-autoupdate", "--url", "http://localhost:$Port") `
            -RedirectStandardError $script:TunnelLog -WindowStyle Hidden -PassThru
        try { Set-Content -LiteralPath $TunnelPidFile -Value $script:TunnelProcess.Id } catch { }
        $script:TunnelStartedAt = [DateTime]::Now
        $script:TunnelLogPos = 0
        $script:TunnelErrorSince = [DateTime]::MinValue
        return $true
    } catch {
        Write-Host (" [!] Khong chay duoc cloudflared: {0}" -f $_.Exception.Message) -ForegroundColor DarkYellow
        return $false
    }
}

# Reads the https://xxxx.trycloudflare.com address once cloudflared prints it.
function Update-PublicUrl {
    if ($script:PublicUrl -or -not $script:TunnelProcess) { return }
    try {
        if (-not (Test-Path -LiteralPath $script:TunnelLog)) { return }
        $fs = New-Object System.IO.FileStream -ArgumentList $script:TunnelLog, ([System.IO.FileMode]::Open), ([System.IO.FileAccess]::Read), ([System.IO.FileShare]::ReadWrite)
        $reader = New-Object System.IO.StreamReader -ArgumentList $fs
        $text = $reader.ReadToEnd()
        $reader.Close()
        $m = [regex]::Match($text, 'https://[a-z0-9-]+\.trycloudflare\.com')
        if ($m.Success) { $script:PublicUrl = $m.Value }
    } catch { }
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

function Stop-Tunnel {
    if ($script:TunnelProcess) {
        try { Stop-Process -Id $script:TunnelProcess.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
    $script:TunnelProcess = $null
    $script:TunnelStarted = $false
    $script:PublicUrl = ""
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
        return "starting"
    }
    if (-not (Find-Cloudflared)) { return "missing" }
    return "error"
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
    $sinceRestart = ($now - $script:TunnelLastRestart).TotalSeconds
    if (-not $script:TunnelStarted -or -not $script:TunnelProcess) {
        if ($sinceRestart -ge 20 -and (Find-Cloudflared)) { Restart-Tunnel "chua chay" }
        return
    }
    if ($script:TunnelProcess.HasExited) {
        if ($sinceRestart -ge 10) { Restart-Tunnel "cloudflared da thoat" }
        return
    }

    Update-PublicUrl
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

    # No address after 45 s, or connection errors for 2 minutes: start over.
    if (-not $script:PublicUrl -and ($now - $script:TunnelStartedAt).TotalSeconds -ge 45 -and $sinceRestart -ge 45) {
        Restart-Tunnel "khong lay duoc dia chi"
        return
    }
    if ($script:TunnelErrorSince -ne [DateTime]::MinValue -and ($now - $script:TunnelErrorSince).TotalSeconds -ge 120 -and $sinceRestart -ge 60) {
        Restart-Tunnel "mat ket noi qua lau"
    }
}

$TunnelStarted = $false
if ($TunnelEnabled) { $TunnelStarted = Start-Tunnel }
if ($TunnelStarted) {
    Write-Host " - Dang mo duong ham Internet (Cloudflare)..." -ForegroundColor Gray
    for ($i = 0; $i -lt 60 -and -not $PublicUrl; $i++) {
        Start-Sleep -Milliseconds 250
        Update-PublicUrl
    }
}

# ---------------------------------------------------------------------------
# Shared state (kept in memory + persisted so a server restart does not lose it)
# ---------------------------------------------------------------------------
$ServerVersion = 6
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
        [byte[]]$BodyBytes
    )
    $statusText = Get-StatusText $StatusCode
    $header = "HTTP/1.1 $StatusCode $statusText`r`n" +
              "Content-Type: $ContentType`r`n" +
              "Content-Length: $($BodyBytes.Length)`r`n" +
              "Cache-Control: no-store, no-cache, must-revalidate`r`n" +
              "Pragma: no-cache`r`n" +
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

function Send-RawJson {
    param($Stream, [int]$StatusCode, [string]$Json)
    if ([string]::IsNullOrEmpty($Json)) { $Json = "{}" }
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Json)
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
    for ($i = 1; $i -lt $lines.Length; $i++) {
        if ($lines[$i] -match '^(?i)Content-Length:\s*(\d+)\s*$') { $contentLength = [int]$Matches[1] }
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

function Send-StaticFile {
    param($Stream, [string]$UrlPath, [bool]$ViaTunnel = $false)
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
    if ($fullPath.StartsWith($rootPrefix + "Others\", [System.StringComparison]::OrdinalIgnoreCase)) {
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
        Send-HttpResponse -Stream $Stream -StatusCode 200 -ContentType (Get-MimeType $fullPath) -BodyBytes $bytes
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
} elseif ($PublicUrl) {
    Write-Host " - Internet address  : $PublicUrl" -ForegroundColor Green
    Write-Host "   Sinh vien dung 4G hay Wi-Fi nao cung diem danh duoc." -ForegroundColor Gray
} elseif ($TunnelStarted) {
    Write-Host " - Internet address  : dang cho Cloudflare, trang giang vien se tu cap nhat." -ForegroundColor DarkYellow
} else {
    Write-Host " [!] Chua co cloudflared: sinh vien phai cung Wi-Fi voi may nay." -ForegroundColor DarkYellow
    Write-Host "     Cai 1 lan de SV dung 4G/mang bat ky: winget install --id Cloudflare.cloudflared" -ForegroundColor DarkYellow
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
    if (-not $Listener.Pending()) {
        try { Invoke-TunnelWatchdog } catch { }
        Start-Sleep -Milliseconds 30
        continue
    }

    $client = $Listener.AcceptTcpClient()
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

        $method = $request.Method
        $path = $request.Path
        $body = $request.Body
        $viaTunnel = [bool]$request.ViaTunnel

        # Only the teacher's own PC may change the class list or collect check-ins:
        # never through the Internet tunnel, never from a student's phone on the same Wi-Fi.
        $teacherOnly = ($path -eq "/api/state" -and $method -eq "POST") -or ($path -eq "/api/checkins-poll")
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

        if ($path -eq "/api/info") {
            Update-PublicUrl
            Send-Json $stream 200 ([ordered]@{
                ok = $true
                version = $ServerVersion
                lanUrl = $LanUrl
                publicUrl = $PublicUrl
                tunnelEnabled = $TunnelEnabled
                tunnel = (Get-TunnelStatus)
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
                Send-StaticFile $stream "/locked.html" $viaTunnel
            } else {
                Send-StaticFile $stream $path $viaTunnel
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
    Stop-Tunnel
}
