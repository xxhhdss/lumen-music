@echo off
cd /d "%~dp0"
if not exist "dist\index.html" (
  echo Building Lumen Music renderer...
  call npm run build
)
if not exist "dist-electron\main.cjs" (
  echo Building Lumen Music main process...
  call npm run build:electron
)
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
