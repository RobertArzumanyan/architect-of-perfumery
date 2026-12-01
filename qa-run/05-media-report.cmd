@echo off
cd /d "%~dp0..\backend"
node "%~dp0media-report.cjs" > "%~dp005-media-report.log" 2>&1
