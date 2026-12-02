@echo off
rem Keeps the HOMEROOM agent running: restarts it 5 seconds after it exits.
cd /d "%~dp0"
:loop
echo [%date% %time%] starting agent>> agent.log
node --env-file=.env server.ts >> agent.log 2>&1
echo [%date% %time%] agent exited with %errorlevel%, restarting in 5s>> agent.log
timeout /t 5 /nobreak > nul
goto loop
