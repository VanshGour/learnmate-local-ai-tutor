from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow() -> datetime:
    """Return timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


class StudyMaterial(Base):
    """Ingested PDF, URL, pasted text, or image note."""

    __tablename__ = "study_materials"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    source_type = Column(String(32), nullable=False)  # pdf | text | url | image
    source_ref = Column(String(512), default="")
    raw_text = Column(Text, nullable=False)
    summary = Column(Text, default="")
    chunk_count = Column(Integer, default=0)
    has_embeddings = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    chunks = relationship(
        "DocumentChunk",
        back_populates="material",
        cascade="all, delete-orphan",
        order_by="DocumentChunk.chunk_index",
    )


class DocumentChunk(Base):
    """Overlapping text chunk with optional local dense embedding vector."""

    __tablename__ = "document_chunks"

    id = Column(Integer, primary_key=True, index=True)
    material_id = Column(Integer, ForeignKey("study_materials.id", ondelete="CASCADE"), nullable=False, index=True)
    chunk_index = Column(Integer, nullable=False)
    content = Column(Text, nullable=False)
    token_count = Column(Integer, default=0)
    embedding_json = Column(Text, nullable=True)  # JSON-encoded float list from local embedder
    created_at = Column(DateTime(timezone=True), default=utcnow)

    material = relationship("StudyMaterial", back_populates="chunks")


class Syllabus(Base):
    """Top-level curriculum or course container."""

    __tablename__ = "syllabi"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    topics = relationship(
        "Topic",
        back_populates="syllabus",
        cascade="all, delete-orphan",
        order_by="Topic.order_index",
    )


class Topic(Base):
    """Hierarchical syllabus node with SM-2 spaced repetition state and mastery score."""

    __tablename__ = "topics"

    id = Column(Integer, primary_key=True, index=True)
    syllabus_id = Column(Integer, ForeignKey("syllabi.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_id = Column(Integer, ForeignKey("topics.id", ondelete="CASCADE"), nullable=True, index=True)
    code = Column(String(32), default="")  # e.g. "1", "1.1"
    title = Column(String(255), nullable=False)
    description = Column(Text, default="")
    order_index = Column(Integer, default=0)

    # Mastery & SM-2 Spaced Repetition fields
    mastery_score = Column(Float, default=0.0)  # 0.0 to 100.0
    ease_factor = Column(Float, default=2.5)
    interval_days = Column(Integer, default=0)
    repetitions = Column(Integer, default=0)
    next_review_at = Column(DateTime(timezone=True), nullable=True)
    last_reviewed_at = Column(DateTime(timezone=True), nullable=True)
    source_material_id = Column(Integer, ForeignKey("study_materials.id", ondelete="SET NULL"), nullable=True)

    syllabus = relationship("Syllabus", back_populates="topics")
    parent = relationship("Topic", remote_side=[id], back_populates="children")
    children = relationship("Topic", back_populates="parent", cascade="all, delete-orphan")
    questions = relationship("PracticeQuestion", back_populates="topic", cascade="all, delete-orphan")


class PracticeQuestion(Base):
    """Generated question grounded in retrieved study material chunks."""

    __tablename__ = "practice_questions"

    id = Column(Integer, primary_key=True, index=True)
    topic_id = Column(Integer, ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True)
    question_type = Column(String(64), default="Conceptual")
    difficulty = Column(String(32), default="Medium")
    prompt = Column(Text, nullable=False)
    hint = Column(Text, default="")
    reference_answer = Column(Text, default="")
    key_concepts_json = Column(Text, default="[]")
    source_chunk_ids_json = Column(Text, default="[]")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    topic = relationship("Topic", back_populates="questions")
    attempts = relationship("PracticeAttempt", back_populates="question", cascade="all, delete-orphan")


class PracticeAttempt(Base):
    """Evaluated student answer and AI rubric feedback."""

    __tablename__ = "practice_attempts"

    id = Column(Integer, primary_key=True, index=True)
    question_id = Column(Integer, ForeignKey("practice_questions.id", ondelete="CASCADE"), nullable=False, index=True)
    topic_id = Column(Integer, ForeignKey("topics.id", ondelete="CASCADE"), nullable=False, index=True)
    user_answer = Column(Text, nullable=False)
    score = Column(Float, nullable=False)  # 0.0 to 10.0
    feedback = Column(Text, nullable=False)
    strengths_json = Column(Text, default="[]")
    missing_concepts_json = Column(Text, default="[]")
    follow_up_tip = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    question = relationship("PracticeQuestion", back_populates="attempts")


class AppSetting(Base):
    """Local key-value settings persisted in SQLite."""

    __tablename__ = "app_settings"

    key = Column(String(128), primary_key=True)
    value = Column(Text, nullable=False)
