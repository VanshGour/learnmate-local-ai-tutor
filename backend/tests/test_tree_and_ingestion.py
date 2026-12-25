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


def test_recompute_ancestor_mastery_three_levels_up():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Session = sessionmaker(bind=engine)
    Base.metadata.create_all(bind=engine)

    with Session() as db:
        syl = Syllabus(title="Systems", description="Core")
        db.add(syl)
        db.flush()

        root = Topic(syllabus_id=syl.id, code="1", title="Backend", mastery_score=0.0)
        db.add(root)
        db.flush()

        mod_a = Topic(syllabus_id=syl.id, parent_id=root.id, code="1.1", title="Databases", mastery_score=0.0)
        mod_b = Topic(syllabus_id=syl.id, parent_id=root.id, code="1.2", title="Caching", mastery_score=50.0)
        db.add_all([mod_a, mod_b])
        db.flush()

        leaf1 = Topic(syllabus_id=syl.id, parent_id=mod_a.id, code="1.1.1", title="Indexing", mastery_score=90.0)
        leaf2 = Topic(syllabus_id=syl.id, parent_id=mod_a.id, code="1.1.2", title="Transactions", mastery_score=70.0)
        db.add_all([leaf1, leaf2])
        db.commit()

        recompute_ancestor_mastery(db, leaf2)
        db.commit()
        db.refresh(mod_a)
        db.refresh(root)

        assert mod_a.mastery_score == 80.0
        assert root.mastery_score == 65.0


def test_clean_whitespace_and_chunk_edge_cases():
    assert clean_whitespace("hello\r\n\r\n\r\nworld   test") == "hello\n\nworld test"
    assert chunk_text("   ") == []
    assert chunk_text("short single note", chunk_size=100, overlap=10) == ["short single note"]
