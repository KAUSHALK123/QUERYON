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
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    user_id TEXT PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'analyst',
                    is_active INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    last_seen_at TEXT NOT NULL
                )
                """
            )
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS dataset_grants (
                    dataset_id TEXT NOT NULL,
                    grantee_user_id TEXT NOT NULL,
                    granted_by TEXT NOT NULL,
                    permission TEXT NOT NULL DEFAULT 'read',
                    created_at TEXT NOT NULL,
                    PRIMARY KEY (dataset_id, grantee_user_id)
                )
                """
            )
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS audit_events (
                    event_id TEXT PRIMARY KEY,
                    actor_user_id TEXT,
                    action TEXT NOT NULL,
                    target TEXT,
                    detail TEXT,
                    created_at TEXT NOT NULL
                )
                """
            )
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS workflows (
                    workflow_id TEXT PRIMARY KEY,
                    owner_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    description TEXT NOT NULL,
                    steps_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS workflow_runs (
                    run_id TEXT PRIMARY KEY,
                    owner_id TEXT NOT NULL,
                    workflow_id TEXT NOT NULL,
                    workflow_name TEXT NOT NULL,
                    dataset_id TEXT NOT NULL,
                    dataset_filename TEXT NOT NULL,
                    status TEXT NOT NULL,
                    trace_json TEXT NOT NULL,
                    summary TEXT NOT NULL,
                    llm_calls INTEGER NOT NULL DEFAULT 0,
                    tokens_used INTEGER NOT NULL DEFAULT 0,
                    duration_ms REAL NOT NULL DEFAULT 0.0,
                    created_at TEXT NOT NULL
                )
                """
            )
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS saved_prompts (
                    prompt_id TEXT PRIMARY KEY,
                    owner_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    prompt_text TEXT NOT NULL,
                    category TEXT NOT NULL DEFAULT 'general',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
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

    # --- RBAC Users, Dataset Grants & Audit Events ---

    def upsert_user(
        self,
        user_id: str,
        email: str,
        name: str,
        default_role: str = "analyst",
    ) -> dict[str, Any]:
        now = _utc_now()
        clean_email = email.strip().lower()
        clean_name = (name or clean_email.split("@")[0]).strip()
        with self._lock, self._connect() as con:
            row = con.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
            if row is None:
                con.execute(
                    """
                    INSERT INTO users (user_id, email, name, role, is_active, created_at, last_seen_at)
                    VALUES (?, ?, ?, ?, 1, ?, ?)
                    """,
                    (user_id, clean_email, clean_name, default_role, now, now),
                )
                con.commit()
                row = con.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
            else:
                con.execute(
                    "UPDATE users SET last_seen_at = ?, email = ? WHERE user_id = ?",
                    (now, clean_email, user_id),
                )
                con.commit()
                row = con.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return self._row_to_user(row)

    def get_user(self, user_id: str) -> Optional[dict[str, Any]]:
        with self._lock, self._connect() as con:
            row = con.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return self._row_to_user(row) if row else None

    def get_user_by_email(self, email: str) -> Optional[dict[str, Any]]:
        with self._lock, self._connect() as con:
            row = con.execute("SELECT * FROM users WHERE email = ?", (email.strip().lower(),)).fetchone()
        return self._row_to_user(row) if row else None

    def list_users(self) -> list[dict[str, Any]]:
        with self._lock, self._connect() as con:
            rows = con.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()
        return [self._row_to_user(r) for r in rows]

    def update_user_role(self, user_id: str, role: str) -> dict[str, Any]:
        with self._lock, self._connect() as con:
            cur = con.execute("UPDATE users SET role = ? WHERE user_id = ?", (role, user_id))
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"User '{user_id}' not found.")
            row = con.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return self._row_to_user(row)

    def update_user_status(self, user_id: str, is_active: bool) -> dict[str, Any]:
        with self._lock, self._connect() as con:
            cur = con.execute("UPDATE users SET is_active = ? WHERE user_id = ?", (1 if is_active else 0, user_id))
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"User '{user_id}' not found.")
            row = con.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return self._row_to_user(row)

    def grant_dataset_access(
        self, dataset_id: str, grantee_user_id: str, granted_by: str, permission: str = "read"
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._lock, self._connect() as con:
            con.execute(
                """
                INSERT INTO dataset_grants (dataset_id, grantee_user_id, granted_by, permission, created_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(dataset_id, grantee_user_id) DO UPDATE SET permission = excluded.permission, granted_by = excluded.granted_by
                """,
                (dataset_id, grantee_user_id, granted_by, permission, now),
            )
            con.commit()
        return {"dataset_id": dataset_id, "grantee_user_id": grantee_user_id, "permission": permission, "created_at": now}

    def revoke_dataset_access(self, dataset_id: str, grantee_user_id: str) -> None:
        with self._lock, self._connect() as con:
            con.execute(
                "DELETE FROM dataset_grants WHERE dataset_id = ? AND grantee_user_id = ?",
                (dataset_id, grantee_user_id),
            )
            con.commit()

    def has_dataset_grant(self, dataset_id: str, user_id: str) -> bool:
        with self._lock, self._connect() as con:
            row = con.execute(
                "SELECT 1 FROM dataset_grants WHERE dataset_id = ? AND grantee_user_id = ?",
                (dataset_id, user_id),
            ).fetchone()
        return row is not None

    def list_granted_dataset_ids(self, user_id: str) -> list[str]:
        with self._lock, self._connect() as con:
            rows = con.execute(
                "SELECT dataset_id FROM dataset_grants WHERE grantee_user_id = ?",
                (user_id,),
            ).fetchall()
        return [r["dataset_id"] for r in rows]

    def record_audit_event(
        self, actor_user_id: Optional[str], action: str, target: Optional[str] = None, detail: Optional[str] = None
    ) -> None:
        event_id = f"evt_{uuid.uuid4().hex[:10]}"
        now = _utc_now()
        with self._lock, self._connect() as con:
            con.execute(
                """
                INSERT INTO audit_events (event_id, actor_user_id, action, target, detail, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (event_id, actor_user_id, action, target, detail, now),
            )
            con.commit()

    def list_audit_events(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._lock, self._connect() as con:
            rows = con.execute(
                "SELECT * FROM audit_events ORDER BY created_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [
            {
                "event_id": r["event_id"],
                "actor_user_id": r["actor_user_id"],
                "action": r["action"],
                "target": r["target"],
                "detail": r["detail"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    def claim_legacy_session_ownership(self, old_session_id: str, new_user_id: str) -> int:
        """Explicitly migrate anonymous session chats & pins to an authenticated user_id."""
        with self._lock, self._connect() as con:
            c1 = con.execute(
                "UPDATE chats SET session_id = ? WHERE session_id = ?",
                (new_user_id, old_session_id),
            ).rowcount
            c2 = con.execute(
                "UPDATE pinned_items SET session_id = ? WHERE session_id = ?",
                (new_user_id, old_session_id),
            ).rowcount
            con.commit()
        return int(c1 + c2)

    @staticmethod
    def _row_to_user(row: sqlite3.Row) -> dict[str, Any]:
        return {
            "user_id": row["user_id"],
            "email": row["email"],
            "name": row["name"],
            "role": row["role"],
            "is_active": bool(row["is_active"]),
            "created_at": row["created_at"],
            "last_seen_at": row["last_seen_at"],
        }

    # --- Custom Workflows, Execution Traces & Saved Prompts ---

    def list_workflows(self, owner_id: str) -> list[dict[str, Any]]:
        with self._lock, self._connect() as con:
            rows = con.execute(
                "SELECT * FROM workflows WHERE owner_id = ? ORDER BY updated_at DESC",
                (owner_id,),
            ).fetchall()
        return [
            {
                "workflow_id": r["workflow_id"],
                "name": r["name"],
                "description": r["description"],
                "steps": json.loads(r["steps_json"]),
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
            for r in rows
        ]

    def create_workflow(
        self, owner_id: str, name: str, description: str, steps: list[dict[str, Any]]
    ) -> dict[str, Any]:
        wf_id = f"wf_{uuid.uuid4().hex[:10]}"
        now = _utc_now()
        with self._lock, self._connect() as con:
            con.execute(
                """
                INSERT INTO workflows (workflow_id, owner_id, name, description, steps_json, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (wf_id, owner_id, name.strip(), description.strip(), json.dumps(steps), now, now),
            )
            con.commit()
        return self.get_workflow(owner_id, wf_id)

    def get_workflow(self, owner_id: str, workflow_id: str) -> dict[str, Any]:
        with self._lock, self._connect() as con:
            r = con.execute(
                "SELECT * FROM workflows WHERE workflow_id = ? AND owner_id = ?",
                (workflow_id, owner_id),
            ).fetchone()
        if not r:
            raise KeyError(f"Workflow '{workflow_id}' not found.")
        return {
            "workflow_id": r["workflow_id"],
            "name": r["name"],
            "description": r["description"],
            "steps": json.loads(r["steps_json"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }

    def update_workflow(
        self, owner_id: str, workflow_id: str, name: str, description: str, steps: list[dict[str, Any]]
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._lock, self._connect() as con:
            cur = con.execute(
                """
                UPDATE workflows SET name = ?, description = ?, steps_json = ?, updated_at = ?
                WHERE workflow_id = ? AND owner_id = ?
                """,
                (name.strip(), description.strip(), json.dumps(steps), now, workflow_id, owner_id),
            )
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"Workflow '{workflow_id}' not found.")
        return self.get_workflow(owner_id, workflow_id)

    def delete_workflow(self, owner_id: str, workflow_id: str) -> None:
        with self._lock, self._connect() as con:
            cur = con.execute(
                "DELETE FROM workflows WHERE workflow_id = ? AND owner_id = ?",
                (workflow_id, owner_id),
            )
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"Workflow '{workflow_id}' not found.")

    def record_workflow_run(
        self,
        owner_id: str,
        workflow_id: str,
        workflow_name: str,
        dataset_id: str,
        dataset_filename: str,
        status: str,
        trace: list[dict[str, Any]],
        summary: str,
        llm_calls: int = 0,
        tokens_used: int = 0,
        duration_ms: float = 0.0,
    ) -> dict[str, Any]:
        run_id = f"run_{uuid.uuid4().hex[:10]}"
        now = _utc_now()
        with self._lock, self._connect() as con:
            con.execute(
                """
                INSERT INTO workflow_runs (
                    run_id, owner_id, workflow_id, workflow_name, dataset_id, dataset_filename,
                    status, trace_json, summary, llm_calls, tokens_used, duration_ms, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id, owner_id, workflow_id, workflow_name, dataset_id, dataset_filename,
                    status, json.dumps(trace), summary, llm_calls, tokens_used, duration_ms, now,
                ),
            )
            con.commit()
        return {
            "run_id": run_id,
            "workflow_id": workflow_id,
            "workflow_name": workflow_name,
            "dataset_id": dataset_id,
            "dataset_filename": dataset_filename,
            "status": status,
            "trace": trace,
            "summary": summary,
            "llm_calls": llm_calls,
            "tokens_used": tokens_used,
            "duration_ms": duration_ms,
            "created_at": now,
        }

    def list_workflow_runs(self, owner_id: str, limit: int = 25) -> list[dict[str, Any]]:
        with self._lock, self._connect() as con:
            rows = con.execute(
                "SELECT * FROM workflow_runs WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?",
                (owner_id, limit),
            ).fetchall()
        return [
            {
                "run_id": r["run_id"],
                "workflow_id": r["workflow_id"],
                "workflow_name": r["workflow_name"],
                "dataset_id": r["dataset_id"],
                "dataset_filename": r["dataset_filename"],
                "status": r["status"],
                "trace": json.loads(r["trace_json"]),
                "summary": r["summary"],
                "llm_calls": r["llm_calls"],
                "tokens_used": r["tokens_used"],
                "duration_ms": r["duration_ms"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]

    def list_saved_prompts(self, owner_id: str) -> list[dict[str, Any]]:
        with self._lock, self._connect() as con:
            rows = con.execute(
                "SELECT * FROM saved_prompts WHERE owner_id = ? ORDER BY updated_at DESC",
                (owner_id,),
            ).fetchall()
        return [
            {
                "prompt_id": r["prompt_id"],
                "title": r["title"],
                "prompt_text": r["prompt_text"],
                "category": r["category"],
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
            for r in rows
        ]

    def create_saved_prompt(
        self, owner_id: str, title: str, prompt_text: str, category: str = "general"
    ) -> dict[str, Any]:
        pid = f"prm_{uuid.uuid4().hex[:10]}"
        now = _utc_now()
        with self._lock, self._connect() as con:
            con.execute(
                """
                INSERT INTO saved_prompts (prompt_id, owner_id, title, prompt_text, category, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (pid, owner_id, title.strip(), prompt_text.strip(), category.strip() or "general", now, now),
            )
            con.commit()
        return {
            "prompt_id": pid,
            "title": title.strip(),
            "prompt_text": prompt_text.strip(),
            "category": category.strip() or "general",
            "created_at": now,
            "updated_at": now,
        }

    def update_saved_prompt(
        self, owner_id: str, prompt_id: str, title: str, prompt_text: str, category: str = "general"
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._lock, self._connect() as con:
            cur = con.execute(
                """
                UPDATE saved_prompts SET title = ?, prompt_text = ?, category = ?, updated_at = ?
                WHERE prompt_id = ? AND owner_id = ?
                """,
                (title.strip(), prompt_text.strip(), category.strip() or "general", now, prompt_id, owner_id),
            )
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"Saved prompt '{prompt_id}' not found.")
        return {
            "prompt_id": prompt_id,
            "title": title.strip(),
            "prompt_text": prompt_text.strip(),
            "category": category.strip() or "general",
            "updated_at": now,
        }

    def delete_saved_prompt(self, owner_id: str, prompt_id: str) -> None:
        with self._lock, self._connect() as con:
            cur = con.execute(
                "DELETE FROM saved_prompts WHERE prompt_id = ? AND owner_id = ?",
                (prompt_id, owner_id),
            )
            con.commit()
            if cur.rowcount == 0:
                raise KeyError(f"Saved prompt '{prompt_id}' not found.")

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
