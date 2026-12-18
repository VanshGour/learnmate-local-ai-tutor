import json
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app.config import settings
from app.database import Base, SessionLocal, engine, get_db
from app.models import (
    DocumentChunk,
    PracticeAttempt,
    PracticeQuestion,
    StudyMaterial,
    Syllabus,
    Topic,
)
from app.schemas import (
    AttemptFeedbackOut,
    GenerateQuestionRequest,
    LlmStatusOut,
    MaterialDetailOut,
    MaterialSummaryOut,
    ModuleProgressOut,
    ParseSyllabusRequest,
    QuestionOut,
    RagSearchHitOut,
    RagSearchRequest,
    RevisionItemOut,
    SettingsUpdateRequest,
    SubmitAnswerRequest,
    SyllabusCreateRequest,
    SyllabusOut,
    TextIngestRequest,
    TopicCreateRequest,
    TopicNodeOut,
    UrlIngestRequest,
)
from app.services.cache import cache
from app.services.ingestion import (
    chunk_text,
    clean_whitespace,
    extract_pdf_text,
    extract_url_text,
    inspect_image_metadata,
)
from app.services.llm_client import (
    embed_texts,
    extract_image_study_notes,
    generate_practice_question,
    get_runtime_config,
    grade_student_answer,
    parse_syllabus_hierarchy,
    probe_ollama,
    save_runtime_config,
)
from app.services.rag import hybrid_search
from app.services.seeder import seed_initial_workspace
from app.services.spaced_repetition import (
    format_due_label,
    recompute_ancestor_mastery,
    update_sm2_schedule,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_workspace(db)
    finally:
        db.close()
    yield


app = FastAPI(title=settings.app_name, version="1.0.0", lifespan=lifespan)

_serverless_bootstrapped = False


@app.middleware("http")
async def _ensure_serverless_db(request, call_next):
    global _serverless_bootstrapped
    if not _serverless_bootstrapped and not app.dependency_overrides:
        Base.metadata.create_all(bind=engine)
        db = SessionLocal()
        try:
            seed_initial_workspace(db)
        finally:
            db.close()
        _serverless_bootstrapped = True
    return await call_next(request)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _build_topic_tree(topics: list[Topic]) -> list[TopicNodeOut]:
    """Serialize flat adjacency-list topics into a sorted nested tree."""
    by_id: dict[int, TopicNodeOut] = {}
    for t in topics:
        by_id[t.id] = TopicNodeOut(
            id=t.id,
            syllabus_id=t.syllabus_id,
            parent_id=t.parent_id,
            code=t.code,
            title=t.title,
            description=t.description,
            order_index=t.order_index,
            mastery_score=t.mastery_score,
            ease_factor=t.ease_factor,
            interval_days=t.interval_days,
            repetitions=t.repetitions,
            next_review_at=t.next_review_at,
            last_reviewed_at=t.last_reviewed_at,
            source_material_id=t.source_material_id,
            children=[],
        )

    roots: list[TopicNodeOut] = []
    for t in sorted(topics, key=lambda item: (item.order_index, item.id)):
        node = by_id[t.id]
        if t.parent_id and t.parent_id in by_id:
            by_id[t.parent_id].children.append(node)
        else:
            roots.append(node)
    return roots


async def _store_material_and_chunks(
    db: Session,
    title: str,
    source_type: str,
    source_ref: str,
    raw_text: str,
    auto_parse_syllabus: bool,
    syllabus_id: Optional[int],
) -> tuple[StudyMaterial, Optional[SyllabusOut]]:
    """Persist study material, create overlapping chunks, compute embeddings, and optionally build syllabus."""
    cleaned = clean_whitespace(raw_text)
    summary = cleaned[:240] + ("..." if len(cleaned) > 240 else "")
    material = StudyMaterial(
        title=title[:255],
        source_type=source_type,
        source_ref=source_ref[:512],
        raw_text=cleaned,
        summary=summary,
        chunk_count=0,
        has_embeddings=0,
    )
    db.add(material)
    db.flush()

    chunks = chunk_text(cleaned, chunk_size=150, overlap=25)
    config = get_runtime_config(db)
    embeddings = await embed_texts(chunks, config)

    for idx, content in enumerate(chunks):
        emb_json = json.dumps(embeddings[idx]) if embeddings and idx < len(embeddings) else None
        db.add(
            DocumentChunk(
                material_id=material.id,
                chunk_index=idx,
                content=content,
                token_count=len(content.split()),
                embedding_json=emb_json,
            )
        )
    material.chunk_count = len(chunks)
    material.has_embeddings = 1 if embeddings else 0
    db.commit()
    db.refresh(material)
    cache.invalidate_prefix("rag:")
    cache.invalidate_prefix("progress:")

    created_syllabus: Optional[SyllabusOut] = None
    if auto_parse_syllabus:
        created_syllabus = await _parse_material_into_syllabus(
            db=db,
            material=material,
            syllabus_id=syllabus_id,
            syllabus_title=title,
        )

    return material, created_syllabus


async def _parse_material_into_syllabus(
    db: Session,
    material: StudyMaterial,
    syllabus_id: Optional[int] = None,
    syllabus_title: Optional[str] = None,
) -> SyllabusOut:
    """Use local LLM (or outline heuristic) to build hierarchical Topic nodes from a StudyMaterial."""
    config = get_runtime_config(db)
    parsed, _mode = await parse_syllabus_hierarchy(material.title, material.raw_text, config)

    syllabus: Optional[Syllabus] = db.get(Syllabus, syllabus_id) if syllabus_id else None
    if syllabus is None:
        syllabus = Syllabus(
            title=(syllabus_title or parsed.get("syllabus_title") or material.title)[:255],
            description=f"Parsed from {material.source_type.upper()}: {material.title}",
        )
        db.add(syllabus)
        db.flush()

    existing_root_count = (
        db.query(Topic).filter(Topic.syllabus_id == syllabus.id, Topic.parent_id.is_(None)).count()
    )
    now = datetime.now(timezone.utc)

    for m_idx, mod in enumerate(parsed.get("modules", []), start=1):
        mod_node = Topic(
            syllabus_id=syllabus.id,
            parent_id=None,
            code=str(mod.get("code") or (existing_root_count + m_idx)),
            title=str(mod.get("title", f"Module {m_idx}"))[:255],
            description=str(mod.get("description", "")),
            order_index=existing_root_count + m_idx,
            mastery_score=0.0,
            source_material_id=material.id,
        )
        db.add(mod_node)
        db.flush()

        for s_idx, sub in enumerate(mod.get("subtopics", []), start=1):
            db.add(
                Topic(
                    syllabus_id=syllabus.id,
                    parent_id=mod_node.id,
                    code=str(sub.get("code") or f"{mod_node.code}.{s_idx}"),
                    title=str(sub.get("title", f"Topic {s_idx}"))[:255],
                    description=str(sub.get("description", "")),
                    order_index=s_idx,
                    mastery_score=0.0,
                    ease_factor=2.5,
                    interval_days=1,
                    repetitions=0,
                    next_review_at=now + timedelta(days=1),
                    source_material_id=material.id,
                )
            )

    db.commit()
    db.refresh(syllabus)
    return SyllabusOut(
        id=syllabus.id,
        title=syllabus.title,
        description=syllabus.description,
        created_at=syllabus.created_at,
        topics=_build_topic_tree(syllabus.topics),
    )


@app.get("/api/health")
def health_check():
    return {"status": "ok", "app": settings.app_name, "cache": cache.stats()}


@app.get("/api/cache/stats")
def get_cache_stats():
    return cache.stats()


@app.get("/api/llm/status", response_model=LlmStatusOut)
async def get_llm_status(db: Session = Depends(get_db)):
    config = get_runtime_config(db)
    ollama_up, models = await probe_ollama(config.ollama_base_url)
    if ollama_up:
        mode = "local_ollama"
    elif config.openai_api_key:
        mode = "openai_compatible"
    else:
        mode = "offline_heuristic"

    return LlmStatusOut(
        ollama_reachable=ollama_up,
        ollama_base_url=config.ollama_base_url,
        active_model=config.active_model,
        embed_model=config.embed_model,
        vision_model=config.vision_model,
        available_models=models,
        mode=mode,
        openai_api_base=config.openai_api_base,
        has_openai_key=bool(config.openai_api_key),
    )


@app.put("/api/llm/settings", response_model=LlmStatusOut)
async def update_llm_settings(payload: SettingsUpdateRequest, db: Session = Depends(get_db)):
    save_runtime_config(db, payload.model_dump())
    return await get_llm_status(db)


@app.get("/api/materials", response_model=list[MaterialSummaryOut])
def list_materials(db: Session = Depends(get_db)):
    rows = db.query(StudyMaterial).order_by(StudyMaterial.created_at.desc()).all()
    return [
        MaterialSummaryOut(
            id=m.id,
            title=m.title,
            source_type=m.source_type,
            source_ref=m.source_ref,
            summary=m.summary,
            chunk_count=m.chunk_count,
            has_embeddings=bool(m.has_embeddings),
            created_at=m.created_at,
        )
        for m in rows
    ]


@app.get("/api/materials/{material_id}", response_model=MaterialDetailOut)
def get_material(material_id: int, db: Session = Depends(get_db)):
    m = db.get(StudyMaterial, material_id)
    if not m:
        raise HTTPException(status_code=404, detail="Study material not found")
    return MaterialDetailOut(
        id=m.id,
        title=m.title,
        source_type=m.source_type,
        source_ref=m.source_ref,
        summary=m.summary,
        chunk_count=m.chunk_count,
        has_embeddings=bool(m.has_embeddings),
        created_at=m.created_at,
        raw_text=m.raw_text,
    )


@app.delete("/api/materials/{material_id}")
def delete_material(material_id: int, db: Session = Depends(get_db)):
    m = db.get(StudyMaterial, material_id)
    if not m:
        raise HTTPException(status_code=404, detail="Study material not found")
    db.delete(m)
    db.commit()
    return {"deleted": material_id}


@app.post("/api/materials/text")
async def ingest_text_material(payload: TextIngestRequest, db: Session = Depends(get_db)):
    material, syllabus = await _store_material_and_chunks(
        db=db,
        title=payload.title,
        source_type="text",
        source_ref="pasted-notes",
        raw_text=payload.content,
        auto_parse_syllabus=payload.auto_parse_syllabus,
        syllabus_id=payload.syllabus_id,
    )
    return {
        "material": MaterialSummaryOut(
            id=material.id,
            title=material.title,
            source_type=material.source_type,
            source_ref=material.source_ref,
            summary=material.summary,
            chunk_count=material.chunk_count,
            has_embeddings=bool(material.has_embeddings),
            created_at=material.created_at,
        ),
        "syllabus": syllabus,
    }


@app.post("/api/materials/url")
async def ingest_url_material(payload: UrlIngestRequest, db: Session = Depends(get_db)):
    try:
        scraped_title, extracted_text = await extract_url_text(payload.url)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to fetch URL: {exc}") from exc

    final_title = payload.title or scraped_title
    material, syllabus = await _store_material_and_chunks(
        db=db,
        title=final_title,
        source_type="url",
        source_ref=payload.url,
        raw_text=extracted_text,
        auto_parse_syllabus=payload.auto_parse_syllabus,
        syllabus_id=payload.syllabus_id,
    )
    return {
        "material": MaterialSummaryOut(
            id=material.id,
            title=material.title,
            source_type=material.source_type,
            source_ref=material.source_ref,
            summary=material.summary,
            chunk_count=material.chunk_count,
            has_embeddings=bool(material.has_embeddings),
            created_at=material.created_at,
        ),
        "syllabus": syllabus,
    }


@app.post("/api/materials/upload")
async def ingest_file_material(
    file: UploadFile = File(...),
    title: Optional[str] = Form(default=None),
    auto_parse_syllabus: bool = Form(default=True),
    syllabus_id: Optional[int] = Form(default=None),
    db: Session = Depends(get_db),
):
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    filename = file.filename or "study-upload"
    ext = Path(filename).suffix.lower()
    final_title = title or Path(filename).stem.replace("_", " ").replace("-", " ").title()

    if ext == ".pdf":
        try:
            extracted_text = extract_pdf_text(raw_bytes)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        source_type = "pdf"
    elif ext in {".png", ".jpg", ".jpeg", ".webp", ".bmp"}:
        try:
            width, height, fmt = inspect_image_metadata(raw_bytes, filename)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid image file: {exc}") from exc
        config = get_runtime_config(db)
        extracted_text, _vision_mode = await extract_image_study_notes(
            raw_bytes, filename, width, height, fmt, config
        )
        source_type = "image"
    elif ext in {".txt", ".md", ".csv", ".rst"}:
        extracted_text = raw_bytes.decode("utf-8", errors="replace")
        source_type = "text"
    else:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Upload PDF, PNG/JPG/WEBP image, or TXT/MD notes.",
        )

    material, syllabus = await _store_material_and_chunks(
        db=db,
        title=final_title,
        source_type=source_type,
        source_ref=filename,
        raw_text=extracted_text,
        auto_parse_syllabus=auto_parse_syllabus,
        syllabus_id=syllabus_id,
    )
    return {
        "material": MaterialSummaryOut(
            id=material.id,
            title=material.title,
            source_type=material.source_type,
            source_ref=material.source_ref,
            summary=material.summary,
            chunk_count=material.chunk_count,
            has_embeddings=bool(material.has_embeddings),
            created_at=material.created_at,
        ),
        "syllabus": syllabus,
    }


@app.post("/api/rag/search", response_model=list[RagSearchHitOut])
async def search_rag_chunks(payload: RagSearchRequest, db: Session = Depends(get_db)):
    cache_key = f"rag:{payload.query.strip().lower()}:{payload.top_k}:{payload.material_id or 'all'}"
    cached = cache.get_json(cache_key)
    if cached is not None:
        return [RagSearchHitOut(**item) for item in cached]

    config = get_runtime_config(db)
    query_embs = await embed_texts([payload.query], config)
    q_vec = query_embs[0] if query_embs else None
    hits = hybrid_search(
        db=db,
        query=payload.query,
        query_embedding=q_vec,
        top_k=payload.top_k,
        material_id=payload.material_id,
    )
    out = [
        RagSearchHitOut(
            chunk_id=h.chunk_id,
            material_id=h.material_id,
            material_title=h.material_title,
            chunk_index=h.chunk_index,
            content=h.content,
            bm25_score=h.bm25_score,
            vector_score=h.vector_score,
            rrf_score=h.rrf_score,
        )
        for h in hits
    ]
    cache.set_json(cache_key, [item.model_dump() for item in out], ttl_seconds=120)
    return out


@app.get("/api/syllabi", response_model=list[SyllabusOut])
def list_syllabi(db: Session = Depends(get_db)):
    syllabi = db.query(Syllabus).order_by(Syllabus.id.asc()).all()
    return [
        SyllabusOut(
            id=s.id,
            title=s.title,
            description=s.description,
            created_at=s.created_at,
            topics=_build_topic_tree(s.topics),
        )
        for s in syllabi
    ]


@app.post("/api/syllabi", response_model=SyllabusOut)
def create_syllabus(payload: SyllabusCreateRequest, db: Session = Depends(get_db)):
    s = Syllabus(title=payload.title, description=payload.description)
    db.add(s)
    db.commit()
    db.refresh(s)
    return SyllabusOut(id=s.id, title=s.title, description=s.description, created_at=s.created_at, topics=[])


@app.delete("/api/syllabi/{syllabus_id}")
def delete_syllabus(syllabus_id: int, db: Session = Depends(get_db)):
    s = db.get(Syllabus, syllabus_id)
    if not s:
        raise HTTPException(status_code=404, detail="Syllabus not found")
    db.delete(s)
    db.commit()
    return {"deleted": syllabus_id}


@app.post("/api/syllabi/parse", response_model=SyllabusOut)
async def parse_syllabus_from_material(payload: ParseSyllabusRequest, db: Session = Depends(get_db)):
    material = db.get(StudyMaterial, payload.material_id)
    if not material:
        raise HTTPException(status_code=404, detail="Study material not found")
    return await _parse_material_into_syllabus(
        db=db,
        material=material,
        syllabus_id=payload.syllabus_id,
        syllabus_title=payload.syllabus_title,
    )


@app.post("/api/topics", response_model=TopicNodeOut)
def create_topic(payload: TopicCreateRequest, db: Session = Depends(get_db)):
    syllabus = db.get(Syllabus, payload.syllabus_id)
    if not syllabus:
        raise HTTPException(status_code=404, detail="Syllabus not found")

    sibling_count = (
        db.query(Topic)
        .filter(Topic.syllabus_id == payload.syllabus_id, Topic.parent_id == payload.parent_id)
        .count()
    )
    topic = Topic(
        syllabus_id=payload.syllabus_id,
        parent_id=payload.parent_id,
        code=payload.code or str(sibling_count + 1),
        title=payload.title,
        description=payload.description,
        order_index=sibling_count + 1,
        mastery_score=0.0,
        next_review_at=datetime.now(timezone.utc) + timedelta(days=1),
    )
    db.add(topic)
    db.commit()
    db.refresh(topic)
    return TopicNodeOut(
        id=topic.id,
        syllabus_id=topic.syllabus_id,
        parent_id=topic.parent_id,
        code=topic.code,
        title=topic.title,
        description=topic.description,
        order_index=topic.order_index,
        mastery_score=topic.mastery_score,
        ease_factor=topic.ease_factor,
        interval_days=topic.interval_days,
        repetitions=topic.repetitions,
        next_review_at=topic.next_review_at,
        last_reviewed_at=topic.last_reviewed_at,
        source_material_id=topic.source_material_id,
        children=[],
    )


@app.delete("/api/topics/{topic_id}")
def delete_topic(topic_id: int, db: Session = Depends(get_db)):
    topic = db.get(Topic, topic_id)
    if not topic:
        raise HTTPException(status_code=404, detail="Topic not found")
    db.delete(topic)
    db.commit()
    return {"deleted": topic_id}


@app.post("/api/practice/generate", response_model=QuestionOut)
async def generate_question(payload: GenerateQuestionRequest, db: Session = Depends(get_db)):
    topic = db.get(Topic, payload.topic_id)
    if not topic:
        raise HTTPException(status_code=404, detail="Topic not found")

    config = get_runtime_config(db)
    query_text = f"{topic.title} {topic.description}".strip()
    query_embs = await embed_texts([query_text], config)
    q_vec = query_embs[0] if query_embs else None

    hits = hybrid_search(
        db=db,
        query=query_text,
        query_embedding=q_vec,
        top_k=4,
        material_id=topic.source_material_id,
    )
    if not hits and topic.source_material_id is not None:
        hits = hybrid_search(db=db, query=query_text, query_embedding=q_vec, top_k=4)

    context_chunks = [h.content for h in hits]
    generated, _mode = await generate_practice_question(
        topic_title=topic.title,
        topic_desc=topic.description,
        context_chunks=context_chunks,
        question_type=payload.question_type,
        difficulty=payload.difficulty,
        config=config,
    )

    q = PracticeQuestion(
        topic_id=topic.id,
        question_type=payload.question_type,
        difficulty=payload.difficulty,
        prompt=generated["prompt"],
        hint=generated["hint"],
        reference_answer=generated["reference_answer"],
        key_concepts_json=json.dumps(generated["key_concepts"]),
        source_chunk_ids_json=json.dumps([h.chunk_id for h in hits]),
    )
    db.add(q)
    db.commit()
    db.refresh(q)

    citations = [
        {"chunk_id": h.chunk_id, "material_title": h.material_title, "rrf_score": h.rrf_score}
        for h in hits
    ]
    return QuestionOut(
        id=q.id,
        topic_id=q.topic_id,
        topic_title=topic.title,
        question_type=q.question_type,
        difficulty=q.difficulty,
        prompt=q.prompt,
        hint=q.hint,
        key_concepts=generated["key_concepts"],
        source_citations=citations,
        created_at=q.created_at,
    )


@app.post("/api/practice/submit", response_model=AttemptFeedbackOut)
async def submit_answer(payload: SubmitAnswerRequest, db: Session = Depends(get_db)):
    question = db.get(PracticeQuestion, payload.question_id)
    if not question:
        raise HTTPException(status_code=404, detail="Practice question not found")
    topic = db.get(Topic, question.topic_id)
    if not topic:
        raise HTTPException(status_code=404, detail="Associated topic not found")

    config = get_runtime_config(db)
    key_concepts = json.loads(question.key_concepts_json or "[]")
    chunk_ids = json.loads(question.source_chunk_ids_json or "[]")
    context_chunks: list[str] = []
    if chunk_ids:
        chunks = db.query(DocumentChunk).filter(DocumentChunk.id.in_(chunk_ids)).all()
        context_chunks = [c.content for c in chunks]

    graded, mode = await grade_student_answer(
        topic_title=topic.title,
        question_prompt=question.prompt,
        reference_answer=question.reference_answer,
        key_concepts=key_concepts,
        user_answer=payload.user_answer,
        context_chunks=context_chunks,
        config=config,
    )

    now = datetime.now(timezone.utc)
    sm2 = update_sm2_schedule(
        score_out_of_10=graded["score"],
        current_mastery=topic.mastery_score,
        ease_factor=topic.ease_factor,
        interval_days=topic.interval_days,
        repetitions=topic.repetitions,
        now=now,
    )

    topic.mastery_score = sm2.mastery_score
    topic.ease_factor = sm2.ease_factor
    topic.interval_days = sm2.interval_days
    topic.repetitions = sm2.repetitions
    topic.next_review_at = sm2.next_review_at
    topic.last_reviewed_at = now
    recompute_ancestor_mastery(db, topic)

    attempt = PracticeAttempt(
        question_id=question.id,
        topic_id=topic.id,
        user_answer=payload.user_answer,
        score=graded["score"],
        feedback=graded["feedback"],
        strengths_json=json.dumps(graded["strengths"]),
        missing_concepts_json=json.dumps(graded["missing_concepts"]),
        follow_up_tip=graded["follow_up_tip"],
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    cache.invalidate_prefix("progress:")

    return AttemptFeedbackOut(
        attempt_id=attempt.id,
        question_id=question.id,
        topic_id=topic.id,
        score=attempt.score,
        feedback=attempt.feedback,
        strengths=graded["strengths"],
        missing_concepts=graded["missing_concepts"],
        follow_up_tip=attempt.follow_up_tip,
        updated_mastery=topic.mastery_score,
        next_review_at=topic.next_review_at,
        interval_days=topic.interval_days,
        inference_mode=mode,
        created_at=attempt.created_at,
    )


@app.get("/api/practice/latest")
def get_latest_practice_state(topic_id: Optional[int] = None, db: Session = Depends(get_db)):
    """Return the latest active question and most recent attempt feedback for initial dashboard load."""
    q_query = db.query(PracticeQuestion)
    if topic_id is not None:
        q_query = q_query.filter(PracticeQuestion.topic_id == topic_id)
    latest_q = q_query.order_by(PracticeQuestion.id.desc()).first()

    latest_attempt = None
    if latest_q:
        latest_attempt = (
            db.query(PracticeAttempt)
            .filter(PracticeAttempt.question_id == latest_q.id)
            .order_by(PracticeAttempt.id.desc())
            .first()
        )

    question_out = None
    if latest_q:
        topic = db.get(Topic, latest_q.topic_id)
        chunk_ids = json.loads(latest_q.source_chunk_ids_json or "[]")
        citations = []
        if chunk_ids:
            rows = (
                db.query(DocumentChunk, StudyMaterial.title)
                .join(StudyMaterial, DocumentChunk.material_id == StudyMaterial.id)
                .filter(DocumentChunk.id.in_(chunk_ids))
                .all()
            )
            citations = [{"chunk_id": c.id, "material_title": title, "rrf_score": 1.0} for c, title in rows]
        question_out = QuestionOut(
            id=latest_q.id,
            topic_id=latest_q.topic_id,
            topic_title=topic.title if topic else "Topic",
            question_type=latest_q.question_type,
            difficulty=latest_q.difficulty,
            prompt=latest_q.prompt,
            hint=latest_q.hint,
            key_concepts=json.loads(latest_q.key_concepts_json or "[]"),
            source_citations=citations,
            created_at=latest_q.created_at,
        )

    feedback_out = None
    if latest_attempt and latest_q:
        topic = db.get(Topic, latest_q.topic_id)
        feedback_out = AttemptFeedbackOut(
            attempt_id=latest_attempt.id,
            question_id=latest_q.id,
            topic_id=latest_q.topic_id,
            score=latest_attempt.score,
            feedback=latest_attempt.feedback,
            strengths=json.loads(latest_attempt.strengths_json or "[]"),
            missing_concepts=json.loads(latest_attempt.missing_concepts_json or "[]"),
            follow_up_tip=latest_attempt.follow_up_tip,
            updated_mastery=topic.mastery_score if topic else 0.0,
            next_review_at=topic.next_review_at if topic else None,
            interval_days=topic.interval_days if topic else 1,
            inference_mode="history",
            created_at=latest_attempt.created_at,
        )

    return {"question": question_out, "feedback": feedback_out}


@app.get("/api/practice/history")
def get_practice_history(limit: int = 20, db: Session = Depends(get_db)):
    rows = (
        db.query(PracticeAttempt, PracticeQuestion, Topic)
        .join(PracticeQuestion, PracticeAttempt.question_id == PracticeQuestion.id)
        .join(Topic, PracticeAttempt.topic_id == Topic.id)
        .order_by(PracticeAttempt.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "attempt_id": a.id,
            "topic_id": t.id,
            "topic_title": t.title,
            "question_type": q.question_type,
            "prompt": q.prompt,
            "user_answer": a.user_answer,
            "score": a.score,
            "feedback": a.feedback,
            "strengths": json.loads(a.strengths_json or "[]"),
            "missing_concepts": json.loads(a.missing_concepts_json or "[]"),
            "created_at": a.created_at,
        }
        for a, q, t in rows
    ]


@app.get("/api/progress")
def get_progress_summary(db: Session = Depends(get_db)):
    cached = cache.get_json("progress:summary")
    if cached is not None:
        return cached

    top_modules = (
        db.query(Topic)
        .filter(Topic.parent_id.is_(None))
        .order_by(Topic.syllabus_id.asc(), Topic.order_index.asc())
        .all()
    )
    module_cards: list[ModuleProgressOut] = []
    for mod in top_modules:
        sub_count = db.query(Topic).filter(Topic.parent_id == mod.id).count()
        module_cards.append(
            ModuleProgressOut(
                topic_id=mod.id,
                title=mod.title,
                mastery_score=round(mod.mastery_score, 1),
                subtopic_count=sub_count,
            )
        )

    leaf_topics = db.query(Topic).filter(Topic.parent_id.isnot(None)).all()
    weak_topics = sorted(leaf_topics, key=lambda t: t.mastery_score)[:5]
    attempts = db.query(PracticeAttempt).all()
    avg_score = round(sum(a.score for a in attempts) / len(attempts), 1) if attempts else 0.0
    overall_mastery = (
        round(sum(m.mastery_score for m in module_cards) / len(module_cards), 1) if module_cards else 0.0
    )

    summary_payload = {
        "modules": [m.model_dump() for m in module_cards],
        "overall_mastery": overall_mastery,
        "total_attempts": len(attempts),
        "average_score": avg_score,
        "knowledge_gaps": [
            {
                "topic_id": t.id,
                "code": t.code,
                "title": t.title,
                "mastery_score": t.mastery_score,
            }
            for t in weak_topics
        ],
    }
    cache.set_json("progress:summary", summary_payload, ttl_seconds=60)
    return summary_payload


@app.get("/api/revision", response_model=list[RevisionItemOut])
def get_revision_schedule(db: Session = Depends(get_db)):
    rows = (
        db.query(Topic, Syllabus.title)
        .join(Syllabus, Topic.syllabus_id == Syllabus.id)
        .filter(Topic.parent_id.isnot(None), Topic.next_review_at.isnot(None))
        .order_by(Topic.next_review_at.asc())
        .all()
    )
    now = datetime.now(timezone.utc)
    items: list[RevisionItemOut] = []
    for topic, syllabus_title in rows:
        due_label, urgency = format_due_label(topic.next_review_at, now)
        items.append(
            RevisionItemOut(
                topic_id=topic.id,
                title=topic.title,
                code=topic.code,
                syllabus_title=syllabus_title,
                mastery_score=topic.mastery_score,
                interval_days=topic.interval_days,
                ease_factor=topic.ease_factor,
                repetitions=topic.repetitions,
                next_review_at=topic.next_review_at,
                due_label=due_label,
                urgency=urgency,
            )
        )
    return items


@app.post("/api/workspace/reset")
def reset_workspace(db: Session = Depends(get_db)):
    """Clear all local user data and re-seed the starter Computer Science curriculum."""
    db.query(PracticeAttempt).delete()
    db.query(PracticeQuestion).delete()
    db.query(Topic).delete()
    db.query(Syllabus).delete()
    db.query(DocumentChunk).delete()
    db.query(StudyMaterial).delete()
    db.commit()
    seed_initial_workspace(db)
    cache.invalidate_prefix("rag:")
    cache.invalidate_prefix("progress:")
    return {"status": "reset_complete"}
