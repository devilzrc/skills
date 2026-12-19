@echo off
setlocal DisableDelayedExpansion
if not "%~2"=="" (
  echo For advanced options run powershell -NoProfile -ExecutionPolicy Bypass -File skills\session-progress\scripts\run.ps1 install --help
  pause
  exit /b 1
)
if "%~1"=="" (
  "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0skills\session-progress\scripts\run.ps1" install --update
) else (
  "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0skills\session-progress\scripts\run.ps1" install --project "%~f1" --update
)
set "result=%errorlevel%"
pause
exit /b %result%
