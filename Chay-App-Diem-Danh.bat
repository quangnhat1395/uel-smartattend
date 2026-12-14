@echo off
chcp 65001 >nul
title UEL SmartAttend - Diem danh QR dong (chay tu ma nguon)
cd /d "%~dp0"
echo ================================================================
echo    UEL SMARTATTEND - KHOI DONG MAY CHU DIEM DANH QR
echo ================================================================
echo  - Giu cua so nay MO trong suot buoi hoc.
echo  - Che do 4G: bat/tat trong Cai dat tren trang giang vien (can cai cloudflared).
echo    Cai 1 lan: winget install --id Cloudflare.cloudflared  (ban .exe khong can)
echo  - Neu Windows hoi "Allow access" cho PowerShell, hay bam Allow.
echo ================================================================
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
echo.
echo May chu da dung. Nhan phim bat ky de dong cua so...
pause >nul
