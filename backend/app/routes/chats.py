"""FastAPI routes for SQLite-persisted multi-chat workspaces & pinned items."""

from typing import Any, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from app.chat_store import chat_store
from app.session_store import session_store

router = APIRouter(prefix="/api/chats", tags=["chats"])


def _require_session(x_session_id: Optional[str]) -> str:
    if not x_session_id or not x_session_id.strip():
        raise HTTPException(status_code=400, detail="Missing X-Session-ID header.")
    return x_session_id.strip()


class CreateChatRequest(BaseModel):
    dataset_id: Optional[str] = None
    title: Optional[str] = None


class RenameChatRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


class AttachDatasetRequest(BaseModel):
    dataset_id: str


def _annotate_availability(session_id: str, chat: dict[str, Any]) -> dict[str, Any]:
    ds_id = chat.get("dataset_id")
    available = False
    if ds_id:
        try:
            session_store.get_dataset(session_id, ds_id)
            available = True
        except KeyError:
            available = False
    return {**chat, "dataset_available": available}


@router.get("")
def list_chats(x_session_id: Optional[str] = Header(default=None)) -> list[dict[str, Any]]:
    session_id = _require_session(x_session_id)
    return [_annotate_availability(session_id, c) for c in chat_store.list_chats(session_id)]


@router.post("")
def create_chat(
    request: CreateChatRequest,
    x_session_id: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    session_id = _require_session(x_session_id)
    ds_filename = None
    if request.dataset_id:
        try:
            entry = session_store.get_dataset(session_id, request.dataset_id)
            ds_filename = entry.filename
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
    chat = chat_store.create_chat(
        session_id=session_id,
        dataset_id=request.dataset_id,
        dataset_filename=ds_filename,
        title=request.title,
    )
    return _annotate_availability(session_id, chat)


@router.get("/{chat_id}")
def get_chat(
    chat_id: str,
    x_session_id: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    session_id = _require_session(x_session_id)
    try:
        return _annotate_availability(session_id, chat_store.get_chat(session_id, chat_id))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch("/{chat_id}")
def rename_chat(
    chat_id: str,
    request: RenameChatRequest,
    x_session_id: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    session_id = _require_session(x_session_id)
    try:
        return _annotate_availability(
            session_id, chat_store.rename_chat(session_id, chat_id, request.title)
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.put("/{chat_id}/dataset")
def attach_dataset_to_chat(
    chat_id: str,
    request: AttachDatasetRequest,
    x_session_id: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    session_id = _require_session(x_session_id)
    try:
        entry = session_store.get_dataset(session_id, request.dataset_id)
        updated = chat_store.set_chat_dataset(
            session_id, chat_id, entry.dataset_id, entry.filename
        )
        return _annotate_availability(session_id, updated)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/{chat_id}")
def delete_chat(
    chat_id: str,
    x_session_id: Optional[str] = Header(default=None),
) -> dict[str, str]:
    session_id = _require_session(x_session_id)
    try:
        chat_store.delete_chat(session_id, chat_id)
        return {"status": "deleted", "chat_id": chat_id}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
