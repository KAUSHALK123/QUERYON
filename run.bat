@echo off
setlocal
cd /d "%~dp0"

echo ============================================
echo   Starting QUERYON (Backend + Frontend)
echo   D: Drive Isolation via env.ps1
echo ============================================

if not exist ".venv\Scripts\uvicorn.exe" (
    echo [ERROR] Python virtual environment not found at .venv\Scripts\uvicorn.exe
    echo Run: . .\env.ps1 ; C:\Python313\python.exe -m venv .venv ; .\.venv\Scripts\pip.exe install -r backend\requirements.txt
    pause
    exit /b 1
)

if not exist "frontend\node_modules\.bin\vite.cmd" (
    echo [ERROR] Frontend dependencies not found at frontend\node_modules
    echo Run: . .\env.ps1 ; cd frontend ; npm install
    pause
    exit /b 1
)

start "QUERYON Backend (8000)" powershell -NoExit -ExecutionPolicy Bypass -Command "Set-Location '%~dp0'; . .\env.ps1; .\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload"

start "QUERYON Frontend (5173)" powershell -NoExit -ExecutionPolicy Bypass -Command "Set-Location '%~dp0'; . .\env.ps1; Set-Location frontend; .\node_modules\.bin\vite.cmd --host 127.0.0.1 --port 5173"

echo Waiting for servers to initialize...
timeout /t 4 /nobreak >nul
start "" "http://127.0.0.1:5173/"

echo QUERYON is running at http://127.0.0.1:5173/ (API at http://127.0.0.1:8000)
endlocal
