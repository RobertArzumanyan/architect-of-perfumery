@echo off
rem Rebuilds the desktop renderer from the current frontend and starts the real Electron app (close the old app window first).
cd /d "%~dp0..\desktop"
call npm run dev
pause
