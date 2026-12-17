"""SQLite persistence for multi-chat workspaces, structured context, and pinned dashboard items."""

from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
from threading import Lock
from typing import Any, Optional
import uuid

from app.config import DB_DIR


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class ChatStore:
    """Lightweight SQLite store for session-owned analytical chats and pinned widgets."""

    def __init__(self, db_path: Optional[Path] = None) -> None:
        self.db_path = db_path or (DB_DIR / "queryon.db")
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = Lock()
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        con = sqlite3.connect(str(self.db_path), check_same_thread=False)
        con.row_factory = sqlite3.Row
        return con

    def _init_db(self) -> None:
        with self._lock, self._connect() as con:
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS chats (
                    chat_id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    dataset_id TEXT,
                    dataset_filename TEXT,
                    title TEXT NOT NULL,
                    messages_json TEXT NOT NULL,
                    analytical_context_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS pinned_items (
                    pin_id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    dataset_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    item_type TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            con.commit()

    def create_chat(
        self,
        session_id: str,
        dataset_id: Optional[str] = None,
        dataset_filename: Optional[str] = None,
        title: Optional[str] = None,
    ) -> dict[str, Any]:
        chat_id = f"chat_{uuid.uuid4().hex[:10]}"
        now = _utc_now()
        chat_title = (title or (f"{dataset_filename} Analysis" if dataset_filename else "New Analysis")).strip()
        with self._lock, self._connect() as con:
            con.execute(
                """
                INSERT INTO chats (
                    chat_id, session_id, dataset_id, dataset_filename, title,
                    messages_json, analytical_context_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (chat_id, session_id, dataset_id, dataset_filename, chat_title, "[]", "{}", now, now),
            )
            con.commit()
        return self.get_chat(session_id, chat_id)

    def get_or_create_dataset_chat(
        self,
        session_id: str,
        dataset_id: str,
        dataset_filename: str,
    ) -> dict[str, Any]:
        """Return the primary analytical conversation for a specific (session_id, dataset_id)."""
        with self._lock, self._connect() as con:
            row = con.execute(
                """
                SELECT chat_id, dataset_id, dataset_filename, title, messages_json,
                       analytical_context_json, created_at, updated_at
                FROM chats
                WHERE session_id = ? AND dataset_id = ?
                ORDER BY updated_at DESC
                LIMIT 1
                """,
                (session_id, dataset_id),
            ).fetchone()
        if row is not None:
            return self._row_to_chat(row)
        return self.create_chat(
            session_id=session_id,
            dataset_id=dataset_id,
            dataset_filename=dataset_filename,
            title=f"{dataset_filename} Analysis",
        )

    def clear_dataset_conversation(
        self, session_id: str, dataset_id: str
    ) -> dict[str, Any]:
        """Clear messages and reset analytical context for a specific dataset conversation."""
        now = _utc_now()
        with self._lock, self._connect() as con:
            con.execute(
                """
                UPDATE chats
                SET messages_json = '[]', analytical_context_json = '{}', updated_at = ?
                WHERE session_id = ? AND dataset_id = ?
                """,
                (now, session_id, dataset_id),
            )
            con.commit()
        return self.get_or_create_dataset_chat(session_id, dataset_id, "")

    def list_chats(self, session_id: str) -> list[dict[str, Any]]:
        with self._lock, self._connect() as con:
            rows = con.execute(
                """
                SELECT chat_id, dataset_id, dataset_filename, title, messages_json,
                       analytical_context_json, created_at, updated_at
                FROM chats
                WHERE session_id = ?
                ORDER BY updated_at DESC
                """,
                (session_id,),
            ).fetchall()
        return [self._row_to_chat(r) for r in rows]

    def get_chat(self, session_id: str, chat_id: str) -> dict[str, Any]:
        with self._lock, self._connect() as con:
            row = con.execute(
                """
                SELECT chat_id, dataset_id, dataset_filename, title, messages_json,
                       analytical_context_json, created_at, updated_at
                FROM chats
                WHERE chat_id = ? AND session_id = ?
                """,
                (chat_id, session_id),
            ).fetchone()
        if row is None:
            raise KeyError(f"Chat '{chat_id}' not found in this session.")
        return self._row_to_chat(row)

    def rename_chat(self, session_id: str, chat_id: str, title: str) -> dict[str, Any]:
        clean = title.strip()
        if not clean:
            raise ValueError("Chat title cannot be empty.")
        now = _utc_now()
        with self._lock, self._connect() as con:
            cur = con.execute(
                "UPDATE chats SET title = ?, updated_at = ? WHERE chat_id = ? AND session_id = ?",
                (clean, now, chat_id, session_id),
            )
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"Chat '{chat_id}' not found in this session.")
        return self.get_chat(session_id, chat_id)

    def set_chat_dataset(
        self,
        session_id: str,
        chat_id: str,
        dataset_id: str,
        dataset_filename: str,
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._lock, self._connect() as con:
            # Reset analytical_context when switching datasets so filters never leak
            cur = con.execute(
                """
                UPDATE chats
                SET dataset_id = ?, dataset_filename = ?, analytical_context_json = '{}', updated_at = ?
                WHERE chat_id = ? AND session_id = ?
                """,
                (dataset_id, dataset_filename, now, chat_id, session_id),
            )
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"Chat '{chat_id}' not found in this session.")
        return self.get_chat(session_id, chat_id)

    def append_exchange(
        self,
        session_id: str,
        chat_id: str,
        user_question: str,
        assistant_response: dict[str, Any],
        analytical_context: dict[str, Any],
    ) -> dict[str, Any]:
        chat = self.get_chat(session_id, chat_id)
        messages = chat["messages"]
        now = _utc_now()
        messages.append(
            {
                "role": "user",
                "content": user_question,
                "created_at": now,
            }
        )
        messages.append(
            {
                "role": "assistant",
                "content": assistant_response.get("answer", ""),
                "response": assistant_response,
                "created_at": now,
            }
        )
        # Keep bounded history in SQLite (last 40 messages)
        bounded_messages = messages[-40:]
        with self._lock, self._connect() as con:
            con.execute(
                """
                UPDATE chats
                SET messages_json = ?, analytical_context_json = ?, updated_at = ?
                WHERE chat_id = ? AND session_id = ?
                """,
                (
                    json.dumps(bounded_messages),
                    json.dumps(analytical_context),
                    now,
                    chat_id,
                    session_id,
                ),
            )
            con.commit()
        return self.get_chat(session_id, chat_id)

    def delete_chat(self, session_id: str, chat_id: str) -> None:
        with self._lock, self._connect() as con:
            cur = con.execute(
                "DELETE FROM chats WHERE chat_id = ? AND session_id = ?",
                (chat_id, session_id),
            )
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"Chat '{chat_id}' not found in this session.")

    # Pinned dashboard items (Phase 4)
    def add_pin(
        self,
        session_id: str,
        dataset_id: str,
        title: str,
        item_type: str,
        payload: dict[str, Any],
    ) -> dict[str, Any]:
        pin_id = f"pin_{uuid.uuid4().hex[:10]}"
        now = _utc_now()
        with self._lock, self._connect() as con:
            con.execute(
                """
                INSERT INTO pinned_items (pin_id, session_id, dataset_id, title, item_type, payload_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (pin_id, session_id, dataset_id, title, item_type, json.dumps(payload), now),
            )
            con.commit()
        return {
            "pin_id": pin_id,
            "dataset_id": dataset_id,
            "title": title,
            "item_type": item_type,
            "payload": payload,
            "created_at": now,
        }

    def list_pins(self, session_id: str) -> list[dict[str, Any]]:
        with self._lock, self._connect() as con:
            rows = con.execute(
                """
                SELECT pin_id, dataset_id, title, item_type, payload_json, created_at
                FROM pinned_items
                WHERE session_id = ?
                ORDER BY created_at DESC
                """,
                (session_id,),
            ).fetchall()
        return [
            {
                "pin_id": r["pin_id"],
                "dataset_id": r["dataset_id"],
                "title": r["title"],
                "item_type": r["item_type"],
                "payload": json.loads(r["payload_json"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    def delete_pin(self, session_id: str, pin_id: str) -> None:
        with self._lock, self._connect() as con:
            cur = con.execute(
                "DELETE FROM pinned_items WHERE pin_id = ? AND session_id = ?",
                (pin_id, session_id),
            )
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"Pinned item '{pin_id}' not found.")

    def clear_session_data(self, session_id: str) -> None:
        with self._lock, self._connect() as con:
            con.execute("DELETE FROM chats WHERE session_id = ?", (session_id,))
            con.execute("DELETE FROM pinned_items WHERE session_id = ?", (session_id,))
            con.commit()

    @staticmethod
    def _row_to_chat(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "chat_id": row["chat_id"],
            "dataset_id": row["dataset_id"],
            "dataset_filename": row["dataset_filename"],
            "title": row["title"],
            "messages": json.loads(row["messages_json"]),
            "analytical_context": json.loads(row["analytical_context_json"]),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }


chat_store = ChatStore()
