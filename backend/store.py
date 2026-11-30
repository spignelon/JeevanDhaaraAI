"""Record storage: MongoDB when configured and reachable, otherwise an in-memory store.

The app must start without any secrets, so a missing database is not an error.
"""
import os
import threading
import time
from typing import Any, Dict, List, Optional
from urllib.parse import quote_plus

from pymongo import MongoClient


def _mongo_uri() -> Optional[str]:
    uri = (os.getenv("MONGO_URI") or "").strip()
    if uri:
        return uri
    user, pwd, cluster = os.getenv("MONGO_USERNAME"), os.getenv("MONGO_PASSWORD"), os.getenv("MONGO_CLUSTER")
    if user and pwd and cluster:
        return f"mongodb+srv://{quote_plus(user)}:{quote_plus(pwd)}@{cluster}/?retryWrites=true&w=majority"
    return None


class Store:
    def __init__(self) -> None:
        self.mode = "memory"
        self.error: Optional[str] = None
        self._mem: Dict[str, List[Dict[str, Any]]] = {}
        self._lock = threading.Lock()
        self._db = None

        uri = _mongo_uri()
        if uri:
            # In Docker the database container may still be starting: retry for a few seconds.
            for attempt in range(5):
                try:
                    client = MongoClient(uri, serverSelectionTimeoutMS=2000)
                    client.admin.command("ping")
                    self._db = client[os.getenv("MONGO_DB_NAME", "jeevandhaara")]
                    self.mode = "mongo"
                    self.error = None
                    break
                except Exception as exc:  # noqa: BLE001 - any failure means "use memory"
                    self.error = str(exc)[:200]
                    time.sleep(1.5)
            if self.mode == "memory":
                print(f"[store] MongoDB unavailable, using in-memory store: {self.error}")

    def insert(self, collection: str, doc: Dict[str, Any]) -> None:
        if self._db is not None:
            self._db[collection].insert_one(dict(doc))
            return
        with self._lock:
            self._mem.setdefault(collection, []).append(dict(doc))

    def find_one(self, collection: str, query: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if self._db is not None:
            found = self._db[collection].find_one(query, {"_id": 0})
            return found
        with self._lock:
            for doc in reversed(self._mem.get(collection, [])):
                if all(doc.get(k) == v for k, v in query.items()):
                    return dict(doc)
        return None

    def list(self, collection: str, limit: int = 200) -> List[Dict[str, Any]]:
        if self._db is not None:
            return list(self._db[collection].find({}, {"_id": 0}).sort("created_at", -1).limit(limit))
        with self._lock:
            return [dict(d) for d in reversed(self._mem.get(collection, []))][:limit]
