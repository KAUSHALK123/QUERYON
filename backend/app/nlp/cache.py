"""Session-isolated & dataset-version-scoped analytical query cache."""

from collections import OrderedDict
import json
from threading import Lock
from typing import Any, Optional

from app.nlp.query_plan import QueryResponse

MAX_CACHE_ENTRIES = 200


class QueryCache:
    """Bounded in-memory cache keyed by session, dataset, version, question, mode, and scope."""

    def __init__(self, max_entries: int = MAX_CACHE_ENTRIES) -> None:
        self._lock = Lock()
        self._max_entries = max_entries
        self._store: OrderedDict[str, dict[str, Any]] = OrderedDict()

    @staticmethod
    def make_key(
        session_id: str,
        dataset_id: str,
        dataset_version: int,
        question: str,
        mode: str,
        scope: str,
        selected_rows: list[int],
        active_filters: list[dict[str, Any]],
    ) -> str:
        payload = {
            "session_id": session_id,
            "dataset_id": dataset_id,
            "version": dataset_version,
            "q": " ".join(question.strip().lower().split()),
            "mode": mode,
            "scope": scope,
            "rows": sorted(selected_rows),
            "filters": active_filters,
        }
        return json.dumps(payload, sort_keys=True)

    def get(self, key: str) -> Optional[QueryResponse]:
        with self._lock:
            raw = self._store.get(key)
            if raw is None:
                return None
            self._store.move_to_end(key)
            resp = QueryResponse.model_validate(raw)
            resp.cache_hit = True
            return resp

    def set(self, key: str, response: QueryResponse) -> None:
        # Never cache errors or clarification prompts or chat-dependent state if unpinned
        if response.route not in ("deterministic", "llm"):
            return
        with self._lock:
            self._store[key] = response.model_dump()
            self._store.move_to_end(key)
            while len(self._store) > self._max_entries:
                self._store.popitem(last=False)

    def invalidate_dataset(self, session_id: str, dataset_id: str) -> None:
        with self._lock:
            to_delete = [
                k
                for k in self._store
                if f'"session_id": "{session_id}"' in k and f'"dataset_id": "{dataset_id}"' in k
            ]
            for k in to_delete:
                self._store.pop(k, None)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


query_cache = QueryCache()
