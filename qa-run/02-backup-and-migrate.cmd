@echo off
setlocal
set LOG=%~dp002-backup-and-migrate.log
echo === %DATE% %TIME% > "%LOG%"
cd /d "%~dp0..\backend"
echo === backup [local only] >> "%LOG%"
node "%~dp0backup.cjs" >> "%LOG%" 2>&1
if errorlevel 1 goto stopped
echo === migrate:status BEFORE >> "%LOG%"
call npm run migrate:status >> "%LOG%" 2>&1
echo === npm run migrate >> "%LOG%"
call npm run migrate >> "%LOG%" 2>&1
echo === migrate exit code %ERRORLEVEL% >> "%LOG%"
echo === migrate:status AFTER >> "%LOG%"
call npm run migrate:status >> "%LOG%" 2>&1
echo === migrate:verify >> "%LOG%"
call npm run migrate:verify >> "%LOG%" 2>&1
goto done
:stopped
echo === STOPPED: backup failed, migrations NOT run >> "%LOG%"
:done
echo === DONE >> "%LOG%"
endlocal
