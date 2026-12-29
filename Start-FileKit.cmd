@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 start "" "%~dp0dist\FileKit-Video.html"
 exit /b
)
node scripts\start.mjs --open
if errorlevel 1 pause
