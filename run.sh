#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "============================================"
echo "  QUERYON — Local Launcher (Linux / macOS)"
echo "============================================"

command -v python3 >/dev/null 2>&1 || { echo "[ERROR] python3 is required."; exit 1; }
command -v node >/dev/null 2>&1 || { echo "[ERROR] node is required."; exit 1; }

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp .env.example .env
  echo "[INFO] Created .env from .env.example."
fi

export PIP_CACHE_DIR="$ROOT_DIR/.cache/pip"
export npm_config_cache="$ROOT_DIR/.cache/npm"
export DATA_DIR="$ROOT_DIR/data"
export UPLOAD_DIR="$ROOT_DIR/data/uploads"
export DB_DIR="$ROOT_DIR/data/db"
export LOG_DIR="$ROOT_DIR/data/logs"

if [ ! -x ".venv/bin/uvicorn" ]; then
  echo "[INFO] Creating .venv and installing backend dependencies..."
  python3 -m venv .venv
  .venv/bin/pip install --upgrade pip
  .venv/bin/pip install -r backend/requirements.txt
fi

if [ ! -x "frontend/node_modules/.bin/vite" ]; then
  echo "[INFO] Installing frontend dependencies..."
  (cd frontend && npm install)
fi

.venv/bin/uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload &
BACK_PID=$!

(cd frontend && ./node_modules/.bin/vite --host 127.0.0.1 --port 5173) &
FRONT_PID=$!

trap 'kill $BACK_PID $FRONT_PID 2>/dev/null || true' EXIT

echo "QUERYON running at http://127.0.0.1:5173/ (API: http://127.0.0.1:8000)"
wait
