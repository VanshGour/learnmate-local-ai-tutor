import time

from app.services.cache import CacheService


def test_cache_hit_miss_and_prefix_invalidation():
    cache = CacheService(redis_url="")
    assert cache.backend_name == "in_memory_ttl"

    assert cache.get_json("rag:missing") is None
    cache.set_json("rag:binary_search", [{"chunk_id": 1}], ttl_seconds=60)
    cache.set_json("progress:summary", {"overall_mastery": 75.0}, ttl_seconds=60)

    assert cache.get_json("rag:binary_search") == [{"chunk_id": 1}]
    assert cache.stats()["hits"] == 1
    assert cache.stats()["misses"] == 1

    cache.invalidate_prefix("rag:")
    assert cache.get_json("rag:binary_search") is None
    assert cache.get_json("progress:summary") == {"overall_mastery": 75.0}


def test_cache_ttl_expiration():
    cache = CacheService(redis_url="")
    cache.set_json("rag:short", {"ok": True}, ttl_seconds=0)
    time.sleep(0.01)
    assert cache.get_json("rag:short") is None
