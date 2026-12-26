import io
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from PIL import Image
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app
from app.services.ingestion import chunk_text
from app.services.rag import compute_bm25_scores, cosine_similarity, tokenize
from app.services.seeder import seed_initial_workspace
from app.services.spaced_repetition import format_due_label, update_sm2_schedule


def test_sm2_spaced_repetition_progression_and_reset():
    now = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)

    # First good recall (score 9.0 -> quality 5) sets interval=1, reps=1
    r1 = update_sm2_schedule(9.0, current_mastery=0.0, ease_factor=2.5, interval_days=0, repetitions=0, now=now)
    assert r1.repetitions == 1
    assert r1.interval_days == 1
    assert r1.mastery_score == 90.0
    assert r1.ease_factor >= 2.5

    # Second good recall sets interval=6, reps=2
    r2 = update_sm2_schedule(8.5, current_mastery=r1.mastery_score, ease_factor=r1.ease_factor, interval_days=r1.interval_days, repetitions=r1.repetitions, now=now)
    assert r2.repetitions == 2
    assert r2.interval_days == 6

    # Poor recall (<6.0 -> quality < 3) resets repetitions to 0 and interval to 1 day
    r3 = update_sm2_schedule(3.0, current_mastery=r2.mastery_score, ease_factor=r2.ease_factor, interval_days=r2.interval_days, repetitions=r2.repetitions, now=now)
    assert r3.repetitions == 0
    assert r3.interval_days == 1
    assert r3.mastery_score < r2.mastery_score


def test_due_label_tiers():
    now = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)
    assert format_due_label(now - timedelta(days=2), now) == ("Overdue (2d)", "overdue")
    assert format_due_label(now + timedelta(days=1), now) == ("Tomorrow", "overdue")
    assert format_due_label(now + timedelta(days=3), now) == ("In 3 days", "soon")
    assert format_due_label(now + timedelta(days=7), now) == ("In 1 week", "scheduled")


def test_chunking_and_bm25_cosine():
    sample = " ".join(["binary search halves sorted arrays"] * 40 + ["hash tables use buckets"] * 40)
    chunks = chunk_text(sample, chunk_size=60, overlap=10)
    assert len(chunks) >= 3

    docs = [tokenize(c) for c in chunks]
    scores = compute_bm25_scores("binary search sorted", docs)
    assert scores[0] > scores[-1]

    assert round(cosine_similarity([1.0, 0.0], [1.0, 0.0]), 4) == 1.0
    assert round(cosine_similarity([1.0, 0.0], [0.0, 1.0]), 4) == 0.0
    assert cosine_similarity([1.0, 0.0], [1.0]) == 0.0
    assert cosine_similarity([0.0, 0.0], [1.0, 0.0]) == 0.0
    assert compute_bm25_scores("binary search", []) == []
    assert compute_bm25_scores("the and of", docs) == [0.0] * len(docs)


@pytest.fixture()
def client(tmp_path):
    db_file = tmp_path / "test_learnmate.db"
    test_engine = create_engine(f"sqlite:///{db_file.as_posix()}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    seed_db = TestingSessionLocal()
    try:
        seed_initial_workspace(seed_db)
    finally:
        seed_db.close()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_api_end_to_end_flow(client: TestClient):
    # 1. Health & seeded syllabus tree
    assert client.get("/api/health").status_code == 200
    syllabi = client.get("/api/syllabi").json()
    assert len(syllabi) >= 1
    first_subtopic = syllabi[0]["topics"][0]["children"][0]

    # 2. Ingest pasted study notes + auto-parse hierarchy
    ingest_res = client.post(
        "/api/materials/text",
        json={
            "title": "Operating Systems Notes",
            "content": "# 1. Virtual Memory\n## 1.1 Paging\nPaging divides virtual memory into fixed-size pages mapped via page tables and TLBs.",
            "auto_parse_syllabus": True,
        },
    )
    assert ingest_res.status_code == 200
    body = ingest_res.json()
    assert body["material"]["chunk_count"] >= 1
    assert len(body["syllabus"]["topics"]) >= 1

    # 3. Upload a generated PNG image note
    img_buf = io.BytesIO()
    Image.new("RGB", (64, 64), color="white").save(img_buf, format="PNG")
    img_buf.seek(0)
    upload_res = client.post(
        "/api/materials/upload",
        files={"file": ("whiteboard.png", img_buf, "image/png")},
        data={"auto_parse_syllabus": "false"},
    )
    assert upload_res.status_code == 200
    assert upload_res.json()["material"]["source_type"] == "image"

    # 4. Hybrid RAG search
    rag_res = client.post("/api/rag/search", json={"query": "binary search halving O(log n)", "top_k": 3})
    assert rag_res.status_code == 200
    hits = rag_res.json()
    assert len(hits) >= 1
    assert hits[0]["bm25_score"] > 0

    # 5. Generate practice question & submit answer -> verify SM-2 + progress update
    q_res = client.post(
        "/api/practice/generate",
        json={"topic_id": first_subtopic["id"], "question_type": "Conceptual", "difficulty": "Medium"},
    )
    assert q_res.status_code == 200
    question = q_res.json()

    sub_res = client.post(
        "/api/practice/submit",
        json={
            "question_id": question["id"],
            "user_answer": "Binary search halves a sorted array on each step, achieving O(log n) worst-case time complexity.",
        },
    )
    assert sub_res.status_code == 200
    feedback = sub_res.json()
    assert 0.0 <= feedback["score"] <= 10.0
    assert feedback["interval_days"] >= 1

    # 6. Revision & Progress endpoints reflect updated data
    rev_res = client.get("/api/revision")
    assert rev_res.status_code == 200
    assert len(rev_res.json()) >= 1

    prog_res = client.get("/api/progress")
    assert prog_res.status_code == 200
    assert prog_res.json()["total_attempts"] >= 2
