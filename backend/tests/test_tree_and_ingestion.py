from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import Syllabus, Topic
from app.services.ingestion import chunk_text, clean_whitespace
from app.services.spaced_repetition import recompute_ancestor_mastery


def test_recompute_ancestor_mastery_propagates_bottom_up():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Session = sessionmaker(bind=engine)
    Base.metadata.create_all(bind=engine)

    with Session() as db:
        syl = Syllabus(title="CS", description="Core")
        db.add(syl)
        db.flush()

        root_mod = Topic(syllabus_id=syl.id, code="1", title="Algorithms", mastery_score=0.0)
        db.add(root_mod)
        db.flush()

        sub1 = Topic(syllabus_id=syl.id, parent_id=root_mod.id, code="1.1", title="Sorting", mastery_score=80.0)
        sub2 = Topic(syllabus_id=syl.id, parent_id=root_mod.id, code="1.2", title="Searching", mastery_score=60.0)
        db.add_all([sub1, sub2])
        db.commit()

        recompute_ancestor_mastery(db, sub2)
        db.commit()
        db.refresh(root_mod)

        assert root_mod.mastery_score == 70.0


def test_clean_whitespace_and_chunk_edge_cases():
    assert clean_whitespace("hello\r\n\r\n\r\nworld   test") == "hello\n\nworld test"
    assert chunk_text("   ") == []
    assert chunk_text("short single note", chunk_size=100, overlap=10) == ["short single note"]
