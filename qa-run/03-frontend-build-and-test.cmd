@echo off
setlocal
set LOG=%~dp003-frontend-build-and-test.log
(
echo === %DATE% %TIME%
cd /d "%~dp0..\frontend"
echo === npm run build [vite build]
call npm run build
echo === exit code %ERRORLEVEL%
echo === npm test [vitest run]
call npm test
echo === exit code %ERRORLEVEL%
echo === DONE
) > "%LOG%" 2>&1
endlocal
