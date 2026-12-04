@echo off
rem Starts the Live Translate API on http://127.0.0.1:8788. Keep this window open.
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Setting up Python environment...
  python -m venv .venv || goto :fail
  ".venv\Scripts\pip" install -r requirements.txt || goto :fail
)
if not exist ".env" (
  echo Missing livetranslate-api\.env - copy .env.example to .env and fill in the Supabase values.
  goto :fail
)
".venv\Scripts\python" -m app
:fail
echo.
echo The Live Translate API stopped. Press any key to close.
pause > nul
