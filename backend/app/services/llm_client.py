import base64
import json
import re
from dataclasses import dataclass
from typing import Any, Optional
import httpx
from sqlalchemy.orm import Session

from app.config import IS_VERCEL, settings
from app.models import AppSetting
from app.services.rag import tokenize


@dataclass
class RuntimeLlmConfig:
    ollama_base_url: str
    active_model: str
    embed_model: str
    vision_model: str
    openai_api_base: str
    openai_api_key: str


def get_runtime_config(db: Session) -> RuntimeLlmConfig:
    """Load persisted LLM settings from SQLite, falling back to environment defaults."""
    rows = {row.key: row.value for row in db.query(AppSetting).all()}
    return RuntimeLlmConfig(
        ollama_base_url=rows.get("ollama_base_url", settings.ollama_base_url).rstrip("/"),
        active_model=rows.get("active_model", settings.default_chat_model),
        embed_model=rows.get("embed_model", settings.default_embed_model),
        vision_model=rows.get("vision_model", settings.default_vision_model),
        openai_api_base=rows.get("openai_api_base", settings.openai_api_base).rstrip("/"),
        openai_api_key=rows.get("openai_api_key", settings.openai_api_key),
    )


def save_runtime_config(db: Session, updates: dict[str, Optional[str]]) -> RuntimeLlmConfig:
    """Persist updated LLM settings in SQLite."""
    for key, value in updates.items():
        if value is None:
            continue
        existing = db.get(AppSetting, key)
        if existing:
            existing.value = value.strip()
        else:
            db.add(AppSetting(key=key, value=value.strip()))
    db.commit()
    return get_runtime_config(db)


async def probe_ollama(ollama_base_url: str) -> tuple[bool, list[str]]:
    """Check if local Ollama daemon is reachable and return installed model names."""
    if IS_VERCEL and ("localhost" in ollama_base_url or "127.0.0.1" in ollama_base_url):
        return False, []
    try:
        async with httpx.AsyncClient(timeout=0.6) as client:
            resp = await client.get(f"{ollama_base_url}/api/tags")
            if resp.status_code == 200:
                data = resp.json()
                models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
                return True, models
    except Exception:
        pass
    return False, []


def _extract_json_block(raw: str) -> dict[str, Any]:
    """Parse JSON object from LLM output, stripping optional markdown code fences."""
    cleaned = raw.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)
    else:
        brace_match = re.search(r"(\{.*\})", cleaned, flags=re.DOTALL)
        if brace_match:
            cleaned = brace_match.group(1)
    return json.loads(cleaned)


async def chat_json(
    system_prompt: str,
    user_prompt: str,
    config: RuntimeLlmConfig,
    temperature: float = 0.3,
) -> tuple[Optional[dict[str, Any]], str]:
    """Invoke local Ollama (or optional OpenAI-compatible API) expecting structured JSON."""
    ollama_up, models = await probe_ollama(config.ollama_base_url)
    if ollama_up:
        chosen_model = config.active_model
        if models and chosen_model not in models:
            # Prefer a chat model that is actually installed if user hasn't pulled default yet
            non_embed = [m for m in models if "embed" not in m.lower()]
            if non_embed:
                chosen_model = non_embed[0]

        payload = {
            "model": chosen_model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "stream": False,
            "format": "json",
            "options": {"temperature": temperature},
        }
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(f"{config.ollama_base_url}/api/chat", json=payload)
                if resp.status_code == 200:
                    content = resp.json().get("message", {}).get("content", "")
                    return _extract_json_block(content), f"local_ollama ({chosen_model})"
        except Exception:
            pass

    if config.openai_api_key:
        base = config.openai_api_base or "https://api.openai.com/v1"
        headers = {"Authorization": f"Bearer {config.openai_api_key}"}
        payload = {
            "model": config.active_model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
            "response_format": {"type": "json_object"},
        }
        try:
            async with httpx.AsyncClient(timeout=45.0) as client:
                resp = await client.post(f"{base}/chat/completions", headers=headers, json=payload)
                if resp.status_code == 200:
                    content = resp.json()["choices"][0]["message"]["content"]
                    return _extract_json_block(content), "openai_compatible"
        except Exception:
            pass

    return None, "offline_heuristic"


async def embed_texts(texts: list[str], config: RuntimeLlmConfig) -> Optional[list[list[float]]]:
    """Generate dense vector embeddings via local Ollama /api/embed if available."""
    if not texts:
        return []
    ollama_up, models = await probe_ollama(config.ollama_base_url)
    if not ollama_up:
        return None

    embed_model = config.embed_model
    if models and embed_model not in models:
        embed_candidates = [m for m in models if "embed" in m.lower() or "minilm" in m.lower()]
        if not embed_candidates:
            return None
        embed_model = embed_candidates[0]

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{config.ollama_base_url}/api/embed",
                json={"model": embed_model, "input": texts},
            )
            if resp.status_code == 200:
                embeddings = resp.json().get("embeddings")
                if isinstance(embeddings, list) and len(embeddings) == len(texts):
                    return embeddings
    except Exception:
        return None
    return None


async def extract_image_study_notes(
    image_bytes: bytes,
    filename: str,
    width: int,
    height: int,
    fmt: str,
    config: RuntimeLlmConfig,
) -> tuple[str, str]:
    """Transcribe notes/diagrams from an uploaded image via local Ollama vision model."""
    ollama_up, models = await probe_ollama(config.ollama_base_url)
    if ollama_up:
        vision_candidates = [
            m for m in models
            if any(tag in m.lower() for tag in ("vision", "llava", "moondream", "minicpm", "qwen2-vl", "qwen2.5vl"))
        ]
        chosen_vision = config.vision_model if config.vision_model in models else (vision_candidates[0] if vision_candidates else "")
        if chosen_vision:
            b64 = base64.b64encode(image_bytes).decode("utf-8")
            payload = {
                "model": chosen_vision,
                "messages": [
                    {
                        "role": "user",
                        "content": (
                            "Extract all study text, formulas, diagrams, and key concepts from this image "
                            "into clean structured markdown notes for studying."
                        ),
                        "images": [b64],
                    }
                ],
                "stream": False,
            }
            try:
                async with httpx.AsyncClient(timeout=90.0) as client:
                    resp = await client.post(f"{config.ollama_base_url}/api/chat", json=payload)
                    if resp.status_code == 200:
                        text = resp.json().get("message", {}).get("content", "").strip()
                        if text:
                            return text, f"vision:{chosen_vision}"
            except Exception:
                pass

    fallback = (
        f"Image Study Note: {filename} ({fmt}, {width}x{height}px).\n\n"
        "No local Ollama vision model (e.g., llama3.2-vision or llava) is currently active to transcribe pixels automatically. "
        "Install a local vision model with `ollama pull llama3.2-vision` or paste supplemental text notes alongside this resource."
    )
    return fallback, "metadata_only"


async def parse_syllabus_hierarchy(
    title: str,
    raw_text: str,
    config: RuntimeLlmConfig,
) -> tuple[dict[str, Any], str]:
    """Parse study material into a 2-level topic hierarchy via local LLM or outline parser."""
    excerpt = raw_text[:6000]
    system_prompt = (
        "You are an expert curriculum designer. Extract a clean hierarchical study syllabus from the provided text. "
        "Return ONLY valid JSON matching this schema:\n"
        "{\n"
        '  "syllabus_title": "string",\n'
        '  "modules": [\n'
        "    {\n"
        '      "code": "1",\n'
        '      "title": "Module Name",\n'
        '      "description": "1-sentence summary",\n'
        '      "subtopics": [\n'
        '        {"code": "1.1", "title": "Subtopic Name", "description": "1-sentence learning objective"}\n'
        "      ]\n"
        "    }\n"
        "  ]\n"
        "}"
    )
    user_prompt = f"Document Title: {title}\n\nStudy Material:\n{excerpt}"

    parsed, mode = await chat_json(system_prompt, user_prompt, config, temperature=0.2)
    if parsed and isinstance(parsed.get("modules"), list) and parsed["modules"]:
        return parsed, mode

    # Deterministic heuristic syllabus parser (headings, numbered sections, or paragraph clustering)
    modules: list[dict[str, Any]] = []
    current_module: Optional[dict[str, Any]] = None
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]

    for ln in lines:
        h_match = re.match(r"^(#{1,3})\s+(.+)$", ln)
        num_sub = re.match(r"^(\d+\.\d+)\s+(.+)$", ln)
        num_mod = re.match(r"^(\d+)[\.\)]\s+(.+)$", ln)

        if h_match:
            level = len(h_match.group(1))
            heading = h_match.group(2).strip()[:120]
            if level <= 2 or current_module is None:
                mod_idx = len(modules) + 1
                current_module = {
                    "code": str(mod_idx),
                    "title": heading,
                    "description": f"Core concepts covering {heading}.",
                    "subtopics": [],
                }
                modules.append(current_module)
            else:
                sub_idx = len(current_module["subtopics"]) + 1
                current_module["subtopics"].append(
                    {
                        "code": f"{current_module['code']}.{sub_idx}",
                        "title": heading,
                        "description": f"Study and practice {heading}.",
                    }
                )
        elif num_mod:
            mod_idx = len(modules) + 1
            heading = num_mod.group(2).strip()[:120]
            current_module = {
                "code": str(mod_idx),
                "title": heading,
                "description": f"Module covering {heading}.",
                "subtopics": [],
            }
            modules.append(current_module)
        elif num_sub and current_module is not None:
            sub_idx = len(current_module["subtopics"]) + 1
            heading = num_sub.group(2).strip()[:120]
            current_module["subtopics"].append(
                {
                    "code": f"{current_module['code']}.{sub_idx}",
                    "title": heading,
                    "description": f"Detailed study of {heading}.",
                }
            )

    if not modules:
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", raw_text) if len(s.strip()) > 25]
        subtopics = []
        for idx, sent in enumerate(sentences[:4], start=1):
            short_title = " ".join(sent.split()[:6]).rstrip(".,;:")
            subtopics.append(
                {
                    "code": f"1.{idx}",
                    "title": short_title,
                    "description": sent[:180],
                }
            )
        if not subtopics:
            subtopics = [{"code": "1.1", "title": f"{title} Fundamentals", "description": f"Core concepts from {title}."}]
        modules = [
            {
                "code": "1",
                "title": title[:120],
                "description": f"Structured study module extracted from {title}.",
                "subtopics": subtopics,
            }
        ]

    for mod in modules:
        if not mod["subtopics"]:
            mod["subtopics"].append(
                {
                    "code": f"{mod['code']}.1",
                    "title": f"{mod['title']} Essentials",
                    "description": mod["description"],
                }
            )

    return {"syllabus_title": title, "modules": modules[:8]}, "offline_heuristic"


async def generate_practice_question(
    topic_title: str,
    topic_desc: str,
    context_chunks: list[str],
    question_type: str,
    difficulty: str,
    config: RuntimeLlmConfig,
) -> tuple[dict[str, Any], str]:
    """Generate a grounded practice question with hint and grading rubric."""
    context_block = "\n\n---\n\n".join(context_chunks[:4]) if context_chunks else f"Topic: {topic_title}. {topic_desc}"

    system_prompt = (
        "You are an expert personal AI tutor. Generate ONE focused active-recall question grounded in the study context. "
        "Return ONLY valid JSON with keys:\n"
        "{\n"
        '  "prompt": "Clear question text",\n'
        '  "hint": "Helpful nudge without revealing the final answer",\n'
        '  "reference_answer": "Concise ideal model answer",\n'
        '  "key_concepts": ["concept 1", "concept 2", "concept 3"]\n'
        "}"
    )
    user_prompt = (
        f"Topic: {topic_title}\n"
        f"Topic Description: {topic_desc}\n"
        f"Question Type: {question_type}\n"
        f"Difficulty: {difficulty}\n\n"
        f"Retrieved Study Context:\n{context_block}"
    )

    parsed, mode = await chat_json(system_prompt, user_prompt, config, temperature=0.4)
    if parsed and parsed.get("prompt"):
        return {
            "prompt": str(parsed["prompt"]).strip(),
            "hint": str(parsed.get("hint", "Focus on the core trade-offs and mechanism.")).strip(),
            "reference_answer": str(parsed.get("reference_answer", "")).strip(),
            "key_concepts": [str(c) for c in parsed.get("key_concepts", [])][:6],
        }, mode

    # Grounded heuristic question generator when running without Ollama
    top_context = context_chunks[0] if context_chunks else topic_desc or topic_title
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", top_context) if len(s.strip()) > 20]
    key_terms = []
    for tok in tokenize(f"{topic_title} {top_context}"):
        if tok not in key_terms and len(tok) >= 4:
            key_terms.append(tok)
        if len(key_terms) >= 5:
            break

    type_templates = {
        "Conceptual": f"Explain the core principle behind {topic_title}, and state its key trade-offs or complexity bounds.",
        "Applied": f"Given a concrete problem involving {topic_title}, how would you apply it step by step and handle edge cases?",
        "System Design": f"Where does {topic_title} fit in a real-world architecture, and what bottlenecks or failure modes must you address?",
        "Quick Recall": f"Define {topic_title} concisely and list its primary properties or invariants.",
    }
    prompt_text = type_templates.get(question_type, type_templates["Conceptual"])
    if difficulty == "Hard":
        prompt_text += " Contrast best-case vs worst-case behavior explicitly."

    ref_answer = " ".join(sentences[:3]) if sentences else f"{topic_title}: {topic_desc}"
    hint_text = (
        f"Think about how {', '.join(key_terms[:3])} interact in {topic_title}."
        if key_terms
        else f"Break {topic_title} down into definition, mechanism, and edge cases."
    )

    return {
        "prompt": prompt_text,
        "hint": hint_text,
        "reference_answer": ref_answer,
        "key_concepts": key_terms or [topic_title.lower()],
    }, "offline_heuristic"


async def grade_student_answer(
    topic_title: str,
    question_prompt: str,
    reference_answer: str,
    key_concepts: list[str],
    user_answer: str,
    context_chunks: list[str],
    config: RuntimeLlmConfig,
) -> tuple[dict[str, Any], str]:
    """Grade student answer on a 0-10 scale with strengths and knowledge gaps."""
    context_block = "\n\n".join(context_chunks[:3])
    system_prompt = (
        "You are a strict yet encouraging AI tutor grading an active-recall answer. "
        "Evaluate correctness, completeness, and depth against the reference answer and study context. "
        "Return ONLY valid JSON:\n"
        "{\n"
        '  "score": 8.0,\n'
        '  "feedback": "2-3 sentence constructive critique",\n'
        '  "strengths": ["what the student got right"],\n'
        '  "missing_concepts": ["specific missed edge cases or terms"],\n'
        '  "follow_up_tip": "1 actionable tip to reach 10/10"\n'
        "}"
    )
    user_prompt = (
        f"Topic: {topic_title}\n"
        f"Question: {question_prompt}\n"
        f"Key Concepts Expected: {', '.join(key_concepts)}\n"
        f"Reference Answer: {reference_answer}\n"
        f"Study Context:\n{context_block}\n\n"
        f"Student Answer:\n{user_answer}"
    )

    parsed, mode = await chat_json(system_prompt, user_prompt, config, temperature=0.2)
    if parsed and "score" in parsed:
        try:
            score = round(max(0.0, min(10.0, float(parsed["score"]))), 1)
            return {
                "score": score,
                "feedback": str(parsed.get("feedback", "")).strip(),
                "strengths": [str(s) for s in parsed.get("strengths", [])][:4],
                "missing_concepts": [str(m) for m in parsed.get("missing_concepts", [])][:4],
                "follow_up_tip": str(parsed.get("follow_up_tip", "")).strip(),
            }, mode
        except (TypeError, ValueError):
            pass

    # Deterministic rubric-based offline grader (token + concept coverage)
    answer_tokens = set(tokenize(user_answer))
    ref_tokens = set(tokenize(f"{reference_answer} {' '.join(key_concepts)}"))

    matched_concepts: list[str] = []
    missed_concepts: list[str] = []
    lower_ans = user_answer.lower()
    for concept in key_concepts:
        concept_tokens = set(tokenize(concept))
        if concept.lower() in lower_ans or (concept_tokens and len(concept_tokens & answer_tokens) / len(concept_tokens) >= 0.5):
            matched_concepts.append(concept)
        else:
            missed_concepts.append(concept)

    concept_ratio = len(matched_concepts) / max(1, len(key_concepts))
    ref_overlap = len(answer_tokens & ref_tokens) / max(1, min(len(ref_tokens), 12))
    word_count = len(user_answer.split())
    depth_bonus = min(1.0, word_count / 24.0)

    if word_count < 3:
        raw_score = 1.5
    else:
        raw_score = 2.0 + 5.0 * concept_ratio + 2.0 * min(1.0, ref_overlap) + 1.0 * depth_bonus
    score = round(max(0.5, min(10.0, raw_score)), 1)

    if score >= 8.0:
        feedback = (
            f"Great answer! You captured the core ideas of {topic_title} clearly"
            + (f", especially {', '.join(matched_concepts[:2])}." if matched_concepts else ".")
        )
    elif score >= 5.5:
        feedback = (
            f"Solid foundation on {topic_title}. You addressed key aspects, though adding more precision on "
            f"{', '.join(missed_concepts[:2]) if missed_concepts else 'edge cases and complexity'} will strengthen your mastery."
        )
    else:
        feedback = (
            f"Good start, but this answer misses several essential points for {topic_title}. "
            "Review the linked study material and explain both the mechanism and edge cases."
        )

    strengths = [f"Covered '{c}'" for c in matched_concepts[:3]]
    if not strengths and word_count >= 5:
        strengths = ["Attempted structured explanation"]

    follow_up = (
        f"Try explicitly addressing: {', '.join(missed_concepts[:2])}."
        if missed_concepts
        else "To reach 10/10, include concrete complexity bounds or a brief example."
    )

    return {
        "score": score,
        "feedback": feedback,
        "strengths": strengths,
        "missing_concepts": missed_concepts[:4],
        "follow_up_tip": follow_up,
    }, "offline_heuristic"
