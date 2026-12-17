"""Session-isolated in-memory dataset store."""

from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
import shutil
import uuid

import pandas as pd

from app.config import MAX_DATASETS_PER_SESSION, UPLOAD_DIR
from app.models import DatasetProfile


@dataclass
class StoredDataset:
    dataset_id: str
    session_id: str
    filename: str
    stored_path: Path
    file_size_bytes: int
    df: pd.DataFrame
    profile: DatasetProfile
    created_at: str
    version: int = 1


class SessionStore:
    """Thread-safe store isolating uploaded datasets per session ID."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._sessions: dict[str, dict[str, StoredDataset]] = {}

    def _session_dir(self, session_id: str) -> Path:
        safe_session = "".join(c for c in session_id if c.isalnum() or c in ("-", "_"))
        if not safe_session:
            safe_session = "default"
        path = UPLOAD_DIR / safe_session
        path.mkdir(parents=True, exist_ok=True)
        return path

    def add_dataset(
        self,
        session_id: str,
        filename: str,
        raw_bytes: bytes,
        df: pd.DataFrame,
        profile: DatasetProfile,
    ) -> StoredDataset:
        with self._lock:
            session_datasets = self._sessions.setdefault(session_id, {})
            if len(session_datasets) >= MAX_DATASETS_PER_SESSION:
                raise ValueError(
                    f"Session dataset limit reached ({MAX_DATASETS_PER_SESSION} files max). "
                    "Please remove a dataset before uploading another."
                )

            dataset_id = profile.dataset_id
            safe_name = Path(filename).name
            stored_path = self._session_dir(session_id) / f"{dataset_id}_{safe_name}"
            stored_path.write_bytes(raw_bytes)

            entry = StoredDataset(
                dataset_id=dataset_id,
                session_id=session_id,
                filename=safe_name,
                stored_path=stored_path,
                file_size_bytes=len(raw_bytes),
                df=df,
                profile=profile,
                created_at=profile.created_at,
            )
            session_datasets[dataset_id] = entry
            return entry

    def list_datasets(self, session_id: str) -> list[DatasetProfile]:
        with self._lock:
            session_datasets = self._sessions.get(session_id, {})
            return [entry.profile for entry in session_datasets.values()]

    def get_dataset(self, session_id: str, dataset_id: str) -> StoredDataset:
        with self._lock:
            session_datasets = self._sessions.get(session_id, {})
            entry = session_datasets.get(dataset_id)
            if entry is None:
                raise KeyError(f"Dataset '{dataset_id}' not found in this session.")
            return entry

    def delete_dataset(self, session_id: str, dataset_id: str) -> None:
        with self._lock:
            session_datasets = self._sessions.get(session_id, {})
            entry = session_datasets.pop(dataset_id, None)
            if entry is None:
                raise KeyError(f"Dataset '{dataset_id}' not found in this session.")
            if entry.stored_path.exists():
                entry.stored_path.unlink(missing_ok=True)

    def clear_session(self, session_id: str) -> None:
        with self._lock:
            self._sessions.pop(session_id, None)
            session_dir = self._session_dir(session_id)
            if session_dir.exists():
                shutil.rmtree(session_dir, ignore_errors=True)

    def find_dataset_by_id(self, dataset_id: str) -> "StoredDataset | None":
        """Locate a dataset across owners (only called after explicit RBAC grant check)."""
        with self._lock:
            for owner_datasets in self._sessions.values():
                if dataset_id in owner_datasets:
                    return owner_datasets[dataset_id]
        return None

    def claim_session_datasets(self, old_session_id: str, new_user_id: str) -> int:
        """Explicitly migrate anonymous session datasets to an authenticated user_id."""
        if not old_session_id or old_session_id == new_user_id:
            return 0
        with self._lock:
            old_map = self._sessions.get(old_session_id, {})
            if not old_map:
                return 0
            target_map = self._sessions.setdefault(new_user_id, {})
            moved = 0
            for ds_id, entry in list(old_map.items()):
                if len(target_map) >= MAX_DATASETS_PER_SESSION:
                    break
                entry.session_id = new_user_id
                target_map[ds_id] = entry
                del old_map[ds_id]
                moved += 1
            if not old_map:
                self._sessions.pop(old_session_id, None)
            return moved

    def total_dataset_count(self) -> int:
        with self._lock:
            return sum(len(m) for m in self._sessions.values())


def new_dataset_id() -> str:
    return f"ds_{uuid.uuid4().hex[:10]}"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


session_store = SessionStore()
