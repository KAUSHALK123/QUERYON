"""FastAPI routes for custom pinned dashboard items."""

from typing import Any, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from app.chat_store import chat_store

router = APIRouter(prefix="/api/pins", tags=["pins"])


def _require_session(x_session_id: Optional[str]) -> str:
    if not x_session_id or not x_session_id.strip():
        raise HTTPException(status_code=400, detail="Missing X-Session-ID header.")
    return x_session_id.strip()


class PinCreateRequest(BaseModel):
    dataset_id: str
    title: str = Field(..., min_length=1, max_length=140)
    item_type: str = Field(..., min_length=1, max_length=40)
    payload: dict[str, Any] = Field(default_factory=dict)


@router.get("")
def list_pins(x_session_id: Optional[str] = Header(default=None)) -> list[dict[str, Any]]:
    return chat_store.list_pins(_require_session(x_session_id))


@router.post("")
def create_pin(
    request: PinCreateRequest,
    x_session_id: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    return chat_store.add_pin(
        session_id=_require_session(x_session_id),
        dataset_id=request.dataset_id,
        title=request.title,
        item_type=request.item_type,
        payload=request.payload,
    )


@router.delete("/{pin_id}")
def delete_pin(
    pin_id: str,
    x_session_id: Optional[str] = Header(default=None),
) -> dict[str, str]:
    try:
        chat_store.delete_pin(_require_session(x_session_id), pin_id)
        return {"status": "deleted", "pin_id": pin_id}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
