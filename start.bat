@echo off
chcp 65001 >nul
title MAKINE PARTISI // 5 Kisilik Sunucu
cd /d "%~dp0"
echo =======================================================
echo   MAKINE PARTISI BASLATILIYOR...
echo =======================================================
if not exist "node_modules" (
  echo Bagimliliklar kuruluyor...
  call npm install
)
start "" "http://localhost:3000"
node server/index.js
pause
