"""FastAPI routes for custom pinned dashboard items."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import AuthenticatedUser, get_authorized_dataset, get_current_user, require_writer
from app.chat_store import chat_store

router = APIRouter(prefix="/api/pins", tags=["pins"])


class PinCreateRequest(BaseModel):
    dataset_id: str
    title: str = Field(..., min_length=1, max_length=140)
    item_type: str = Field(..., min_length=1, max_length=40)
    payload: dict[str, Any] = Field(default_factory=dict)


@router.get("")
def list_pins(user: AuthenticatedUser = Depends(get_current_user)) -> list[dict[str, Any]]:
    return chat_store.list_pins(user.user_id)


@router.post("")
def create_pin(
    request: PinCreateRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    get_authorized_dataset(user, request.dataset_id, write=False)
    return chat_store.add_pin(
        session_id=user.user_id,
        dataset_id=request.dataset_id,
        title=request.title,
        item_type=request.item_type,
        payload=request.payload,
    )


@router.delete("/{pin_id}")
def delete_pin(
    pin_id: str,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, str]:
    try:
        chat_store.delete_pin(user.user_id, pin_id)
        return {"status": "deleted", "pin_id": pin_id}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
