import json
import math
import re
from collections import Counter
from dataclasses import dataclass
from typing import Optional
import numpy as np
from sqlalchemy.orm import Session

from app.models import DocumentChunk, StudyMaterial


STOPWORDS = {
    "the", "is", "at", "which", "on", "a", "an", "and", "or", "in", "to", "of",
    "for", "with", "as", "by", "that", "this", "it", "from", "be", "are", "was",
    "were", "been", "being", "have", "has", "had", "do", "does", "did", "but",
    "if", "then", "than", "so", "such", "into", "about", "what", "why", "how",
}


def tokenize(text: str) -> list[str]:
    """Lowercase alphanumeric tokenizer with stopword filtering."""
    tokens = re.findall(r"[a-z0-9_+#]+", text.lower())
    return [t for t in tokens if len(t) > 1 and t not in STOPWORDS]


@dataclass
class RankedChunk:
    chunk_id: int
    material_id: int
    material_title: str
    chunk_index: int
    content: str
    bm25_score: float
    vector_score: float
    rrf_score: float


def compute_bm25_scores(query: str, docs_tokens: list[list[str]], k1: float = 1.5, b: float = 0.75) -> list[float]:
    """Compute BM25 lexical relevance scores across tokenized document chunks."""
    n_docs = len(docs_tokens)
    if n_docs == 0:
        return []

    query_tokens = tokenize(query)
    if not query_tokens:
        return [0.0] * n_docs

    doc_lens = [len(doc) for doc in docs_tokens]
    avg_dl = sum(doc_lens) / max(1, n_docs)

    df: Counter[str] = Counter()
    tfs: list[Counter[str]] = []
    for tokens in docs_tokens:
        counts = Counter(tokens)
        tfs.append(counts)
        for term in counts.keys():
            df[term] += 1

    scores: list[float] = []
    for idx, tf_map in enumerate(tfs):
        dl = doc_lens[idx]
        doc_score = 0.0
        for term in query_tokens:
            if term not in tf_map:
                continue
            term_df = df[term]
            idf = math.log(1.0 + (n_docs - term_df + 0.5) / (term_df + 0.5))
            freq = tf_map[term]
            denom = freq + k1 * (1.0 - b + b * (dl / max(1.0, avg_dl)))
            doc_score += idf * (freq * (k1 + 1.0)) / max(1e-9, denom)
        scores.append(doc_score)
    return scores


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Compute cosine similarity between two dense embedding vectors."""
    a = np.asarray(vec_a, dtype=np.float32)
    b = np.asarray(vec_b, dtype=np.float32)
    if a.shape != b.shape or a.size == 0:
        return 0.0
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom < 1e-9:
        return 0.0
    return float(np.dot(a, b) / denom)


def hybrid_search(
    db: Session,
    query: str,
    query_embedding: Optional[list[float]] = None,
    top_k: int = 5,
    material_id: Optional[int] = None,
    rrf_k: int = 60,
) -> list[RankedChunk]:
    """Perform Hybrid RAG retrieval fusing BM25 sparse scores and dense cosine similarity via RRF."""
    stmt = db.query(DocumentChunk, StudyMaterial.title).join(
        StudyMaterial, DocumentChunk.material_id == StudyMaterial.id
    )
    if material_id is not None:
        stmt = stmt.filter(DocumentChunk.material_id == material_id)

    rows = stmt.all()
    if not rows:
        return []

    docs_tokens = [tokenize(chunk.content) for chunk, _title in rows]
    bm25_scores = compute_bm25_scores(query, docs_tokens)

    vector_scores: list[float] = [0.0] * len(rows)
    has_vectors = False
    if query_embedding:
        for i, (chunk, _title) in enumerate(rows):
            if chunk.embedding_json:
                try:
                    emb = json.loads(chunk.embedding_json)
                    vector_scores[i] = cosine_similarity(query_embedding, emb)
                    has_vectors = True
                except (ValueError, TypeError):
                    vector_scores[i] = 0.0

    # Rank indices descending for RRF fusion
    bm25_order = sorted(range(len(rows)), key=lambda i: bm25_scores[i], reverse=True)
    bm25_ranks = {idx: rank + 1 for rank, idx in enumerate(bm25_order)}

    vector_ranks: dict[int, int] = {}
    if has_vectors:
        vector_order = sorted(range(len(rows)), key=lambda i: vector_scores[i], reverse=True)
        vector_ranks = {idx: rank + 1 for rank, idx in enumerate(vector_order)}

    ranked: list[RankedChunk] = []
    for i, (chunk, mat_title) in enumerate(rows):
        rrf = 1.0 / (rrf_k + bm25_ranks[i])
        if has_vectors and vector_scores[i] > 0:
            rrf += 1.0 / (rrf_k + vector_ranks[i])
        # Small boost if chunk has exact BM25 match so purely unrelated chunks don't tie above matches
        if bm25_scores[i] > 0:
            rrf += 0.005 * min(bm25_scores[i], 5.0)
        ranked.append(
            RankedChunk(
                chunk_id=chunk.id,
                material_id=chunk.material_id,
                material_title=mat_title,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                bm25_score=round(bm25_scores[i], 4),
                vector_score=round(vector_scores[i], 4),
                rrf_score=round(rrf, 6),
            )
        )

    ranked.sort(key=lambda r: r.rrf_score, reverse=True)
    return ranked[:top_k]
