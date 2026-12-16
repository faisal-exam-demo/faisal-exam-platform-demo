@echo off
cd /d "%~dp0"
if not exist data\db.json node seed.js
start "" http://localhost:3000
node server.js
pause
