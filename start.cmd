@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules call npm ci
if not exist dist\index.html call npm run build
start "" http://localhost:5566
node desktop\server.mjs %*
pause
