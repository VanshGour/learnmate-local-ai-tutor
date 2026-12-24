from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app
from app.services.cache import cache
from app.services.seeder import seed_initial_workspace


def test_rag_search_uses_cache_and_invalidates_on_ingest(tmp_path):
    db_file = tmp_path / "test_cache_int.db"
    test_engine = create_engine(f"sqlite:///{db_file.as_posix()}", connect_args={"check_same_thread": False})
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    with TestingSession() as seed_db:
        seed_initial_workspace(seed_db)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    cache.invalidate_prefix("rag:")
    before_hits = cache.stats()["hits"]

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        r1 = client.post("/api/rag/search", json={"query": "binary search complexity", "top_k": 3})
        assert r1.status_code == 200

        r2 = client.post("/api/rag/search", json={"query": "binary search complexity", "top_k": 3})
        assert r2.status_code == 200
        assert cache.stats()["hits"] > before_hits

        # New ingestion must invalidate cached RAG results
        ingest = client.post(
            "/api/materials/text",
            json={
                "title": "Graph Algorithms",
                "content": "# 1. Graphs\nDijkstra computes shortest paths in weighted graphs with non-negative edges.",
                "auto_parse_syllabus": False,
            },
        )
        assert ingest.status_code == 200
        assert cache.get_json("rag:binary search complexity:3:all") is None
    app.dependency_overrides.clear()
