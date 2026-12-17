"""FastAPI application entrypoint for Phase 1 CSV Data Analytics Platform."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routes.auth_admin import router as auth_admin_router
from app.routes.chats import router as chats_router
from app.routes.datasets import router as datasets_router
from app.routes.pins import router as pins_router
from app.routes.workflows_prompts import router as workflows_prompts_router

app = FastAPI(
    title="QUERYON — AI-Powered Data Analyst API (Phase 4)",
    description="Deterministic CSV analytics + Hybrid NLP + Conversational Intelligence + Interactive BI & Exports.",
    version="0.4.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_admin_router)
app.include_router(datasets_router)
app.include_router(chats_router)
app.include_router(pins_router)
app.include_router(workflows_prompts_router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "phase": "4", "hybrid_nlp": "enabled"}
