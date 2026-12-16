# ============================================================================
#  Build dist\UEL-SmartAttend.exe (one file: web app + server.ps1 + cloudflared)
#
#  Run from the project folder:
#     powershell -NoProfile -ExecutionPolicy Bypass -File packaging\build.ps1
#
#  Needs only what ships with Windows (.NET Framework 4.x csc.exe) plus
#  cloudflared.exe, taken from (in order): -CloudflaredPath, tools\cloudflared.exe,
#  the winget install folder, or downloaded from Cloudflare's GitHub releases.
# ============================================================================
param(
    [string]$CloudflaredPath = ""
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Build = Join-Path $Root "build"
$Stage = Join-Path $Build "stage"
$Dist = Join-Path $Root "dist"
$ZipPath = Join-Path $Build "app.zip"
$ExePath = Join-Path $Dist "UEL-SmartAttend.exe"

# Files the app needs at run time (tests, promo material and Others\ are not shipped).
$AppFiles = @(
    "index.html", "locked.html", "styles.css", "app.js",
    "qr-generator.js", "qr-token.js", "import-parser.js", "xlsx-writer.js",
    "attendance-core.js", "stats-engine.js", "excel-export.js",
    "server.ps1", "sample-class.csv", "HUONG-DAN-SU-DUNG.md",
    "huong-dan-cai-dat-thoi-gian.png", "huong-dan-diem-cong.png",
    "THIRD-PARTY-NOTICES.txt"
)

Write-Host "== Chuan bi thu muc build" -ForegroundColor Cyan
if (Test-Path $Build) { Remove-Item $Build -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $Stage "tools") -Force | Out-Null
New-Item -ItemType Directory -Path $Dist -Force | Out-Null

foreach ($f in $AppFiles) {
    $src = Join-Path $Root $f
    if (-not (Test-Path $src)) { throw "Thieu file: $f" }
    Copy-Item $src (Join-Path $Stage $f)
}

Write-Host "== Lay cloudflared.exe" -ForegroundColor Cyan
$candidates = @(
    $CloudflaredPath,
    (Join-Path $Root "tools\cloudflared.exe"),
    "${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe",
    "$env:ProgramFiles\cloudflared\cloudflared.exe"
) | Where-Object { $_ -and (Test-Path $_) }
$cloudflared = $candidates | Select-Object -First 1
if (-not $cloudflared) {
    $cloudflared = Join-Path $Build "cloudflared.exe"
    $url = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
    Write-Host "   Tai tu $url"
    [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $url -OutFile $cloudflared -UseBasicParsing
}
$sig = Get-AuthenticodeSignature $cloudflared
if ($sig.Status -ne "Valid" -or $sig.SignerCertificate.Subject -notmatch "Cloudflare") {
    throw "cloudflared.exe khong co chu ky hop le cua Cloudflare: $($sig.Status) $($sig.SignerCertificate.Subject)"
}
Write-Host "   $cloudflared ($((& $cloudflared --version) -join ' '))"
Copy-Item $cloudflared (Join-Path $Stage "tools\cloudflared.exe")

Write-Host "== Nen app.zip" -ForegroundColor Cyan
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($Stage, $ZipPath, [System.IO.Compression.CompressionLevel]::Optimal, $false)

Write-Host "== Bien dich UEL-SmartAttend.exe" -ForegroundColor Cyan
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe" }
$fw = Split-Path $csc
& $csc /nologo /target:exe /platform:anycpu /optimize+ `
    "/out:$ExePath" `
    "/win32icon:$(Join-Path $PSScriptRoot 'app.ico')" `
    "/resource:$ZipPath,app.zip" `
    "/reference:$(Join-Path $fw 'System.IO.Compression.dll')" `
    "/reference:$(Join-Path $fw 'System.IO.Compression.FileSystem.dll')" `
    (Join-Path $PSScriptRoot "Launcher.cs")
if ($LASTEXITCODE -ne 0) { throw "csc.exe bao loi ($LASTEXITCODE)" }

$size = [Math]::Round((Get-Item $ExePath).Length / 1MB, 1)
$hash = (Get-FileHash $ExePath -Algorithm SHA256).Hash
Write-Host ""
Write-Host "Xong: $ExePath ($size MB)" -ForegroundColor Green
Write-Host "SHA256: $hash"
