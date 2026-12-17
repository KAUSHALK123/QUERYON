"""FastAPI routes for SQLite-persisted multi-chat workspaces & pinned items."""

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import AuthenticatedUser, get_authorized_dataset, get_current_user, require_writer
from app.chat_store import chat_store

router = APIRouter(prefix="/api/chats", tags=["chats"])


class CreateChatRequest(BaseModel):
    dataset_id: Optional[str] = None
    title: Optional[str] = None


class RenameChatRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


class AttachDatasetRequest(BaseModel):
    dataset_id: str


def _annotate_availability(user: AuthenticatedUser, chat: dict[str, Any]) -> dict[str, Any]:
    ds_id = chat.get("dataset_id")
    available = False
    if ds_id:
        try:
            get_authorized_dataset(user, ds_id, write=False)
            available = True
        except HTTPException:
            available = False
    return {**chat, "dataset_available": available}


@router.get("")
def list_chats(user: AuthenticatedUser = Depends(get_current_user)) -> list[dict[str, Any]]:
    return [_annotate_availability(user, c) for c in chat_store.list_chats(user.user_id)]


@router.post("")
def create_chat(
    request: CreateChatRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    ds_filename = None
    if request.dataset_id:
        entry = get_authorized_dataset(user, request.dataset_id, write=False)
        ds_filename = entry.filename
    chat = chat_store.create_chat(
        session_id=user.user_id,
        dataset_id=request.dataset_id,
        dataset_filename=ds_filename,
        title=request.title,
    )
    return _annotate_availability(user, chat)


@router.get("/{chat_id}")
def get_chat(
    chat_id: str,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        return _annotate_availability(user, chat_store.get_chat(user.user_id, chat_id))
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.patch("/{chat_id}")
def rename_chat(
    chat_id: str,
    request: RenameChatRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    try:
        return _annotate_availability(
            user, chat_store.rename_chat(user.user_id, chat_id, request.title)
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.put("/{chat_id}/dataset")
def attach_dataset_to_chat(
    chat_id: str,
    request: AttachDatasetRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, Any]:
    entry = get_authorized_dataset(user, request.dataset_id, write=False)
    try:
        updated = chat_store.set_chat_dataset(
            user.user_id, chat_id, entry.dataset_id, entry.filename
        )
        return _annotate_availability(user, updated)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/{chat_id}")
def delete_chat(
    chat_id: str,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict[str, str]:
    try:
        chat_store.delete_chat(user.user_id, chat_id)
        return {"status": "deleted", "chat_id": chat_id}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
