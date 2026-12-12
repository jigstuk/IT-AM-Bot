@echo off
setlocal
cd /d "%~dp0"
node start-demo.cjs
if errorlevel 1 pause
