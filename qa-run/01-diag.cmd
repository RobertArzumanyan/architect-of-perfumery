@echo off
setlocal
set ROOT=%~dp0..
set LOG=%~dp001-diag.log
(
echo === %DATE% %TIME%
echo === node / npm
node -v
call npm -v
echo === where psql pg_dump
where psql pg_dump
echo === PostgreSQL installs
dir /b "C:\Program Files\PostgreSQL" 2>&1
echo === listening ports 4000 5173 5432
netstat -ano | findstr /R /C:":4000 " /C:":5173 " /C:":5432 "
echo === node processes
wmic process where "name='node.exe' or name='electron.exe'" get ProcessId,CommandLine 2>&1
echo === migrate:status
cd /d "%ROOT%\backend"
call npm run migrate:status 2>&1
echo === payment configuration [read-only, no secret values]
node "%~dp0payments-config.cjs"
echo === DONE
) > "%LOG%" 2>&1
endlocal
