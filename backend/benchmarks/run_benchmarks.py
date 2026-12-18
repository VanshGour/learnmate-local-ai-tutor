"""Reproducible local benchmarks for LearnMate (Ingestion, Hybrid RAG, API + SM-2)."""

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
from app.services.ingestion import chunk_text
from app.services.rag import hybrid_search
from app.services.seeder import STARTER_NOTES, seed_initial_workspace


EXTRA_DOCS = [
    (
        "Operating Systems & Virtual Memory",
        "Virtual memory uses page tables and a Translation Lookaside Buffer (TLB) to map virtual pages to physical frames. "
        "Page faults trigger OS disk paging, while LRU and Clock page replacement algorithms minimize thrashing. "
        "Mutexes, semaphores, and condition variables synchronize concurrent threads and prevent race conditions or deadlocks.",
    ),
    (
        "Distributed Systems & Consensus",
        "Raft consensus elects a leader using randomized election timeouts and replicates log entries across a quorum of nodes. "
        "The CAP theorem states that during a network partition, a distributed datastore must trade off linearizable Consistency against Availability. "
        "Consistent hashing maps keys onto a ring to minimize key movement when cluster nodes join or leave.",
    ),
    (
        "Computer Networks & HTTP",
        "TCP establishes connections via a three-way SYN, SYN-ACK, ACK handshake and prevents congestion with slow start and AIMD. "
        "TLS 1.3 reduces handshake latency to 1-RTT using Diffie-Hellman key exchange and encrypts application payloads. "
        "HTTP/2 multiplexes streams over a single TCP connection, while HTTP/3 runs over QUIC on UDP to avoid head-of-line blocking.",
    ),
    (
        "Machine Learning Foundations",
        "Gradient descent updates parameters opposite the loss gradient scaled by learning rate, while Adam adapts per-parameter momentum. "
        "Regularization techniques such as L2 weight decay, dropout, and early stopping reduce overfitting and generalization gap. "
        "Precision-recall curves and F1 score evaluate imbalanced classifiers more reliably than raw accuracy.",
    ),
]

EVAL_QUERIES = [
    ("binary search halving sorted array O(log n)", "Computer Science Core Study Guide"),
    ("Merge Sort divide and conquer O(n log n) space", "Computer Science Core Study Guide"),
    ("B-Tree index ACID write-ahead logging MVCC", "Computer Science Core Study Guide"),
    ("Translation Lookaside Buffer page fault thrashing", "Operating Systems & Virtual Memory"),
    ("Raft consensus leader election quorum CAP theorem", "Distributed Systems & Consensus"),
    ("TCP three-way handshake TLS 1.3 QUIC multiplexing", "Computer Networks & HTTP"),
    ("Adam gradient descent dropout L2 overfitting F1", "Machine Learning Foundations"),
    ("token bucket rate limiting Redis cache-aside", "Computer Science Core Study Guide"),
]


def percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, max(0, math.ceil(pct / 100.0 * len(sorted_vals)) - 1))
    return sorted_vals[idx]


def run() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "bench_learnmate.db"
        engine = create_engine(f"sqlite:///{db_path.as_posix()}", connect_args={"check_same_thread": False})
        Session = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        Base.metadata.create_all(bind=engine)

        with Session() as db:
            seed_initial_workspace(db)

            # Ingest extra documents and build deterministic pseudo-dense vectors to benchmark hybrid RRF path
            ingest_times_ms: list[float] = []
            for title, body in EXTRA_DOCS:
                t0 = time.perf_counter()
                mat = StudyMaterial(title=title, source_type="text", source_ref="benchmark", raw_text=body, summary=body[:120])
                db.add(mat)
                db.flush()
                chunks = chunk_text(body, chunk_size=40, overlap=8)
                for idx, c in enumerate(chunks):
                    db.add(DocumentChunk(material_id=mat.id, chunk_index=idx, content=c, token_count=len(c.split())))
                mat.chunk_count = len(chunks)
                db.commit()
                ingest_times_ms.append((time.perf_counter() - t0) * 1000)

            # Add deterministic hashed BoW embeddings (128-d) to all chunks so full Hybrid BM25 + Vector + RRF runs
            all_chunks = db.query(DocumentChunk).all()
            def bow_vec(text: str, dim: int = 128) -> list[float]:
                v = [0.0] * dim
                for tok in text.lower().split():
                    v[hash(tok) % dim] += 1.0
                norm = math.sqrt(sum(x * x for x in v)) or 1.0
                return [x / norm for x in v]

            for ch in all_chunks:
                ch.embedding_json = json.dumps(bow_vec(ch.content))
            db.commit()

            # Benchmark Hybrid RAG (BM25 + Dense Cosine + RRF) over 80 query iterations (10 passes x 8 labeled queries)
            rag_latencies_ms: list[float] = []
            hits_at_1 = 0
            hits_at_3 = 0
            mrr_sum = 0.0
            total_evals = 0

            for pass_idx in range(10):
                for query, expected_title in EVAL_QUERIES:
                    q_vec = bow_vec(query)
                    t0 = time.perf_counter()
                    results = hybrid_search(db=db, query=query, query_embedding=q_vec, top_k=3)
                    rag_latencies_ms.append((time.perf_counter() - t0) * 1000)

                    if pass_idx == 0:
                        total_evals += 1
                        titles = [r.material_title for r in results]
                        if titles and titles[0] == expected_title:
                            hits_at_1 += 1
                        if expected_title in titles:
                            hits_at_3 += 1
                            mrr_sum += 1.0 / (titles.index(expected_title) + 1)

            # Benchmark end-to-end FastAPI Question Gen -> Submit Answer -> SM-2 Update
            def override_db():
                s = Session()
                try:
                    yield s
                finally:
                    s.close()

            app.dependency_overrides[get_db] = override_db
            api_latencies_ms: list[float] = []
            with TestClient(app) as client:
                syllabi = client.get("/api/syllabi").json()
                topic_id = syllabi[0]["topics"][0]["children"][0]["id"]
                for _ in range(10):
                    t0 = time.perf_counter()
                    q = client.post(
                        "/api/practice/generate",
                        json={"topic_id": topic_id, "question_type": "Conceptual", "difficulty": "Medium"},
                    ).json()
                    sub = client.post(
                        "/api/practice/submit",
                        json={
                            "question_id": q["id"],
                            "user_answer": "Binary search halves a sorted array on each step, achieving O(log n) worst-case time and O(1) iterative space.",
                        },
                    )
                    assert sub.status_code == 200
                    api_latencies_ms.append((time.perf_counter() - t0) * 1000)
            app.dependency_overrides.clear()

            rag_sorted = sorted(rag_latencies_ms)
            api_sorted = sorted(api_latencies_ms)
            print("=== LEARNMATE BENCHMARK RESULTS ===")
            print(f"Total indexed chunks: {len(all_chunks)} across {db.query(StudyMaterial).count()} materials")
            print(f"Ingestion mean latency: {statistics.mean(ingest_times_ms):.2f} ms/doc")
            print(
                f"Hybrid RAG (BM25 + 128d Cosine + RRF) over {len(rag_latencies_ms)} queries: "
                f"mean={statistics.mean(rag_latencies_ms):.2f} ms, p95={percentile(rag_sorted, 95):.2f} ms"
            )
            print(
                f"Retrieval accuracy ({total_evals} labeled queries): "
                f"Hit@1={hits_at_1}/{total_evals} ({hits_at_1/total_evals*100:.1f}%), "
                f"Hit@3={hits_at_3}/{total_evals} ({hits_at_3/total_evals*100:.1f}%), "
                f"MRR@3={mrr_sum/total_evals:.3f}"
            )
            print(
                f"E2E Practice Loop (Generate + Grade + SM-2 + Tree Rollup, n=10): "
                f"mean={statistics.mean(api_latencies_ms):.2f} ms, p95={percentile(api_sorted, 95):.2f} ms"
            )
        engine.dispose()


if __name__ == "__main__":
    run()
