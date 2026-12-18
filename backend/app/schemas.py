from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field


class MaterialSummaryOut(BaseModel):
    id: int
    title: str
    source_type: str
    source_ref: str
    summary: str
    chunk_count: int
    has_embeddings: bool
    created_at: datetime


class MaterialDetailOut(MaterialSummaryOut):
    raw_text: str


class TextIngestRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    content: str = Field(..., min_length=10)
    auto_parse_syllabus: bool = True
    syllabus_id: Optional[int] = None


class UrlIngestRequest(BaseModel):
    url: str = Field(..., min_length=5, max_length=1024)
    title: Optional[str] = None
    auto_parse_syllabus: bool = True
    syllabus_id: Optional[int] = None


class TopicNodeOut(BaseModel):
    id: int
    syllabus_id: int
    parent_id: Optional[int]
    code: str
    title: str
    description: str
    order_index: int
    mastery_score: float
    ease_factor: float
    interval_days: int
    repetitions: int
    next_review_at: Optional[datetime]
    last_reviewed_at: Optional[datetime]
    source_material_id: Optional[int]
    children: list["TopicNodeOut"] = Field(default_factory=list)


TopicNodeOut.model_rebuild()


class SyllabusOut(BaseModel):
    id: int
    title: str
    description: str
    created_at: datetime
    topics: list[TopicNodeOut] = Field(default_factory=list)


class SyllabusCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = ""


class TopicCreateRequest(BaseModel):
    syllabus_id: int
    parent_id: Optional[int] = None
    code: str = ""
    title: str = Field(..., min_length=1, max_length=255)
    description: str = ""


class ParseSyllabusRequest(BaseModel):
    material_id: int
    syllabus_id: Optional[int] = None
    syllabus_title: Optional[str] = None


class GenerateQuestionRequest(BaseModel):
    topic_id: int
    question_type: Literal["Conceptual", "Applied", "System Design", "Quick Recall"] = "Conceptual"
    difficulty: Literal["Easy", "Medium", "Hard"] = "Medium"


class QuestionOut(BaseModel):
    id: int
    topic_id: int
    topic_title: str
    question_type: str
    difficulty: str
    prompt: str
    hint: str
    key_concepts: list[str]
    source_citations: list[dict]
    created_at: datetime


class SubmitAnswerRequest(BaseModel):
    question_id: int
    user_answer: str = Field(..., min_length=1)


class AttemptFeedbackOut(BaseModel):
    attempt_id: int
    question_id: int
    topic_id: int
    score: float
    feedback: str
    strengths: list[str]
    missing_concepts: list[str]
    follow_up_tip: str
    updated_mastery: float
    next_review_at: Optional[datetime]
    interval_days: int
    inference_mode: str
    created_at: datetime


class ModuleProgressOut(BaseModel):
    topic_id: int
    title: str
    mastery_score: float
    subtopic_count: int


class RevisionItemOut(BaseModel):
    topic_id: int
    title: str
    code: str
    syllabus_title: str
    mastery_score: float
    interval_days: int
    ease_factor: float
    repetitions: int
    next_review_at: datetime
    due_label: str
    urgency: Literal["overdue", "today", "soon", "scheduled"]


class RagSearchRequest(BaseModel):
    query: str = Field(..., min_length=1)
    top_k: int = Field(default=5, ge=1, le=20)
    material_id: Optional[int] = None


class RagSearchHitOut(BaseModel):
    chunk_id: int
    material_id: int
    material_title: str
    chunk_index: int
    content: str
    bm25_score: float
    vector_score: float
    rrf_score: float


class LlmStatusOut(BaseModel):
    ollama_reachable: bool
    ollama_base_url: str
    active_model: str
    embed_model: str
    vision_model: str
    available_models: list[str]
    mode: Literal["local_ollama", "openai_compatible", "offline_heuristic"]
    openai_api_base: str = ""
    has_openai_key: bool = False


class SettingsUpdateRequest(BaseModel):
    ollama_base_url: Optional[str] = None
    active_model: Optional[str] = None
    embed_model: Optional[str] = None
    vision_model: Optional[str] = None
    openai_api_base: Optional[str] = None
    openai_api_key: Optional[str] = None
