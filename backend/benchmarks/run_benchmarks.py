"""Reproducible scale benchmarks for LearnMate (500+ chunks, Hybrid RAG + Cache-Aside speedup)."""

import json
import math
import statistics
import tempfile
import time
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app
from app.models import DocumentChunk, StudyMaterial
from app.services.cache import cache
from app.services.ingestion import chunk_text
from app.services.rag import hybrid_search
from app.services.seeder import seed_initial_workspace


TOPIC_CORPUS = [
    ("Operating Systems & Virtual Memory", "Virtual memory maps virtual pages to physical frames via page tables and TLB caches. LRU replacement avoids thrashing across processes."),
    ("Distributed Systems & Consensus", "Raft consensus elects a leader with randomized timeouts and replicates log entries across a quorum. CAP theorem balances consistency and availability."),
    ("Computer Networks & QUIC", "TCP establishes connections via three-way SYN ACK handshakes and AIMD congestion control. HTTP/3 runs over QUIC to eliminate head-of-line blocking."),
    ("Database Internals & Indexing", "B-Tree indexes accelerate range scans in logarithmic disk reads while write-ahead logging guarantees ACID durability and MVCC isolation."),
    ("Machine Learning Optimization", "Adam adapts per-parameter momentum for gradient descent while dropout, L2 weight decay, and early stopping mitigate overfitting."),
    ("Systems Security & Cryptography", "HMAC-SHA256 signatures authenticate payload digests in constant time, and JWT bearer tokens enforce stateless authorization boundaries."),
    ("Algorithms & Graph Traversal", "Binary search halves sorted arrays in logarithmic time; Dijkstra computes shortest paths on non-negative graphs using a min-heap priority queue."),
    ("Caching & Rate Limiting", "Redis cache-aside stores hot query payloads with TTL invalidation, and token-bucket rate limiters protect downstream APIs from burst traffic."),
]


def percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, max(0, math.ceil(pct / 100.0 * len(sorted_vals)) - 1))
    return sorted_vals[idx]


def bow_vec(text: str, dim: int = 128) -> list[float]:
    v = [0.0] * dim
    for tok in text.lower().split():
        v[hash(tok) % dim] += 1.0
    norm = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / norm for x in v]


def run() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "bench_scale_learnmate.db"
        engine = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
        Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        Base.metadata.create_all(bind=engine)

        with Session() as db:
            seed_initial_workspace(db)

            # Build a realistic 100-document, 500+ chunk corpus
            ingest_times_ms: list[float] = []
            for doc_idx in range(100):
                base_title, base_body = TOPIC_CORPUS[doc_idx % len(TOPIC_CORPUS)]
                title = f"{base_title} (Module #{doc_idx + 1})"
                expanded_body = " ".join([base_body] * 8)
                t0 = time.perf_counter()
                mat = StudyMaterial(
                    title=title,
                    source_type="text",
                    source_ref=f"bench-doc-{doc_idx + 1}",
                    raw_text=expanded_body,
                    summary=base_body[:120],
                )
                db.add(mat)
                db.flush()
                chunks = chunk_text(expanded_body, chunk_size=35, overlap=7)
                for c_idx, c in enumerate(chunks):
                    db.add(
                        DocumentChunk(
                            material_id=mat.id,
                            chunk_index=c_idx,
                            content=c,
                            token_count=len(c.split()),
                            embedding_json=json.dumps(bow_vec(c)),
                        )
                    )
                mat.chunk_count = len(chunks)
                db.commit()
                ingest_times_ms.append((time.perf_counter() - t0) * 1000)

            total_chunks = db.query(DocumentChunk).count()
            total_docs = db.query(StudyMaterial).count()

            # Measure uncached Hybrid RAG across 40 queries (5 passes x 8 distinct topics)
            eval_queries = [
                ("virtual memory page tables TLB thrashing LRU", "Operating Systems & Virtual Memory"),
                ("Raft consensus leader quorum CAP theorem", "Distributed Systems & Consensus"),
                ("TCP handshake AIMD QUIC HTTP/3 blocking", "Computer Networks & QUIC"),
                ("B-Tree index write-ahead logging ACID MVCC", "Database Internals & Indexing"),
                ("Adam momentum gradient descent dropout overfitting", "Machine Learning Optimization"),
                ("HMAC-SHA256 signatures JWT stateless authorization", "Systems Security & Cryptography"),
                ("binary search sorted array Dijkstra min-heap", "Algorithms & Graph Traversal"),
                ("Redis cache-aside TTL token-bucket rate limiter", "Caching & Rate Limiting"),
            ]

            uncached_ms: list[float] = []
            hits_at_3 = 0
            eval_count = 0
            for p in range(25):
                for q, expected_prefix in eval_queries:
                    q_vec = bow_vec(q)
                    t0 = time.perf_counter()
                    results = hybrid_search(db=db, query=q, query_embedding=q_vec, top_k=3)
                    uncached_ms.append((time.perf_counter() - t0) * 1000)
                    if p == 0:
                        eval_count += 1
                        if any(r.material_title.startswith(expected_prefix) for r in results):
                            hits_at_3 += 1

            # Measure API /api/rag/search cold vs Cache-Aside hit latency
            def override_db():
                s = Session()
                try:
                    yield s
                finally:
                    s.close()

            app.dependency_overrides[get_db] = override_db
            cache.invalidate_prefix("rag:")
            cold_api_ms: list[float] = []
            cached_api_ms: list[float] = []
            with TestClient(app) as client:
                for q, _ in eval_queries:
                    t0 = time.perf_counter()
                    r1 = client.post("/api/rag/search", json={"query": q, "top_k": 3})
                    assert r1.status_code == 200
                    cold_api_ms.append((time.perf_counter() - t0) * 1000)

                    for _ in range(5):
                        t1 = time.perf_counter()
                        r2 = client.post("/api/rag/search", json={"query": q, "top_k": 3})
                        assert r2.status_code == 200
                        cached_api_ms.append((time.perf_counter() - t1) * 1000)
            app.dependency_overrides.clear()

            u_sorted = sorted(uncached_ms)
            c_sorted = sorted(cached_api_ms)
            speedup = statistics.mean(cold_api_ms) / max(0.01, statistics.mean(cached_api_ms))

            print("=== LEARNMATE SCALE BENCHMARK RESULTS ===")
            print(f"Indexed corpus: {total_docs} documents, {total_chunks} chunks")
            print(f"Ingestion + chunking + embedding latency: mean={statistics.mean(ingest_times_ms):.2f} ms/doc")
            print(
                f"Hybrid RAG (BM25 + 128d Cosine + RRF, n={len(uncached_ms)} queries over {total_chunks} chunks): "
                f"mean={statistics.mean(uncached_ms):.2f} ms, p95={percentile(u_sorted, 95):.2f} ms"
            )
            print(f"Top-3 Topic Retrieval Relevance: {hits_at_3}/{eval_count} ({hits_at_3/eval_count*100:.1f}%)")
            print(
                f"API Search Cold vs Cache-Aside ({cache.backend_name}): "
                f"cold={statistics.mean(cold_api_ms):.2f} ms vs cached={statistics.mean(cached_api_ms):.2f} ms "
                f"(p95={percentile(c_sorted, 95):.2f} ms, {speedup:.1f}x faster)"
            )
        engine.dispose()


if __name__ == "__main__":
    run()
