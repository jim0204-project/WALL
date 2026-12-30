@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules call npm ci
if not exist dist\index.html call npm run build
start "" http://localhost:5566
set WALL_LOOP=1
:run
node desktop\server.mjs %*
if %errorlevel%==75 goto run
pause
