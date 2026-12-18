@echo off
setlocal
cd /d "%~dp0"

echo ============================================
echo   QUERYON — Local Launcher (D: Isolation)
echo ============================================

where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH. Install Python 3.11+ and retry.
    pause
    exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH. Install Node.js 18+ and retry.
    pause
    exit /b 1
)

if not exist ".env" (
    if exist ".env.example" (
        copy /Y ".env.example" ".env" >nul
        echo [INFO] Created .env from .env.example (edit .env to add LLM/Supabase keys if needed).
    )
)

if not exist ".venv\Scripts\uvicorn.exe" (
    echo [INFO] Initializing local Python virtual environment in .venv...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Set-Location '%~dp0'; . .\env.ps1; python -m venv .venv; .\.venv\Scripts\pip.exe install --upgrade pip; .\.venv\Scripts\pip.exe install -r backend\requirements.txt"
    if errorlevel 1 (
        echo [ERROR] Failed to initialize .venv or install backend requirements.
        pause
        exit /b 1
    )
)

if not exist "frontend\node_modules\.bin\vite.cmd" (
    echo [INFO] Installing frontend dependencies in frontend\node_modules...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Set-Location '%~dp0'; . .\env.ps1; Set-Location frontend; npm install"
    if errorlevel 1 (
        echo [ERROR] Failed to install frontend dependencies.
        pause
        exit /b 1
    )
)

start "QUERYON Backend (8000)" powershell -NoExit -ExecutionPolicy Bypass -Command "Set-Location '%~dp0'; . .\env.ps1; .\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload"

start "QUERYON Frontend (5173)" powershell -NoExit -ExecutionPolicy Bypass -Command "Set-Location '%~dp0'; . .\env.ps1; Set-Location frontend; .\node_modules\.bin\vite.cmd --host 127.0.0.1 --port 5173"

echo Waiting for servers to initialize...
timeout /t 4 /nobreak >nul
start "" "http://127.0.0.1:5173/"

echo QUERYON is running at http://127.0.0.1:5173/ (API: http://127.0.0.1:8000)
endlocal
