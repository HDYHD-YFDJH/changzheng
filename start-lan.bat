@echo off
setlocal
cd /d "%~dp0"
echo Touch Stream LAN mode
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18+ is required. Install from https://nodejs.org/
  pause
  exit /b 1
)
if not exist node_modules\ws\package.json (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 pause & exit /b 1
)
echo.
echo Host browser: http://localhost:8080/touch-stream.html?lan=1
echo Phone browser: http://PC-LAN-IP:8080/touch-stream.html?lan=1
echo Keep this window open while playing.
start "" http://localhost:8080/touch-stream.html?lan=1
node server.js
pause
