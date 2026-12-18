import json
import time
from typing import Any, Optional
import redis

from app.config import settings


class CacheService:
    """Cache-Aside layer backed by Redis when REDIS_URL is configured, with in-memory TTL fallback."""

    def __init__(self, redis_url: str = "") -> None:
        self._client: Optional[redis.Redis] = None
        self._memory: dict[str, tuple[float, str]] = {}
        self.hits = 0
        self.misses = 0

        if redis_url:
            try:
                client = redis.from_url(redis_url, decode_responses=True, socket_connect_timeout=1.0)
                client.ping()
                self._client = client
            except Exception:
                self._client = None

    @property
    def backend_name(self) -> str:
        return "redis" if self._client is not None else "in_memory_ttl"

    def get_json(self, key: str) -> Optional[Any]:
        if self._client is not None:
            try:
                raw = self._client.get(key)
                if raw is not None:
                    self.hits += 1
                    return json.loads(raw)
                self.misses += 1
                return None
            except Exception:
                pass

        entry = self._memory.get(key)
        if entry is not None:
            expires_at, raw = entry
            if time.monotonic() < expires_at:
                self.hits += 1
                return json.loads(raw)
            self._memory.pop(key, None)
        self.misses += 1
        return None

    def set_json(self, key: str, value: Any, ttl_seconds: int = 120) -> None:
        raw = json.dumps(value, default=str)
        if self._client is not None:
            try:
                self._client.setex(key, ttl_seconds, raw)
                return
            except Exception:
                pass
        if len(self._memory) >= 512:
            # Evict oldest inserted key to keep memory bounded
            self._memory.pop(next(iter(self._memory)), None)
        self._memory[key] = (time.monotonic() + ttl_seconds, raw)

    def invalidate_prefix(self, prefix: str) -> None:
        if self._client is not None:
            try:
                keys = list(self._client.scan_iter(match=f"{prefix}*", count=200))
                if keys:
                    self._client.delete(*keys)
            except Exception:
                pass
        for k in [k for k in self._memory if k.startswith(prefix)]:
            self._memory.pop(k, None)

    def stats(self) -> dict[str, Any]:
        total = self.hits + self.misses
        return {
            "backend": self.backend_name,
            "hits": self.hits,
            "misses": self.misses,
            "hit_rate": round(self.hits / total, 3) if total > 0 else 0.0,
        }


cache = CacheService(settings.redis_url)
