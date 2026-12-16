"""FastAPI application entrypoint for Phase 1 CSV Data Analytics Platform."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routes.datasets import router as datasets_router

app = FastAPI(
    title="QUERYON — AI-Powered Data Analyst API (Phase 1)",
    description="Deterministic CSV upload, profiling, adaptive analytics, charts, data quality, and IQR anomaly detection.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(datasets_router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "phase": "1", "llm_enabled": "false"}
