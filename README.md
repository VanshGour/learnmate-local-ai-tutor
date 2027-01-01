# LearnMate — Personalized Local AI Tutor

[![CI](https://github.com/VanshGour/learnmate-local-ai-tutor/actions/workflows/ci.yml/badge.svg)](https://github.com/VanshGour/learnmate-local-ai-tutor/actions/workflows/ci.yml)

**Live Demo:** https://learnmate-local-ai-tutor.vercel.app

A privacy-first, full-stack **Personalized Local AI Tutor** built for active recall, hierarchical syllabus tracking, Hybrid RAG retrieval, and SM-2 spaced repetition — with local storage and optional local inference. When an external OpenAI-compatible endpoint is configured, relevant inputs may be sent to that provider.

## Screenshots

### Bento Study Dashboard & Active Recall Tutor
![LearnMate Dashboard](docs/screenshots/dashboard.png)

### Hybrid RAG Retrieval Inspector (BM25 + Dense Cosine + RRF)
![Hybrid RAG Retrieval Inspector](docs/screenshots/rag-inspector.png)

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript + Tailwind UI"] --> API["FastAPI REST API"]
    API --> Ingest["Multi-Modal Ingestion\n(PDF, URL, Text, Image)"]
    Ingest --> Chunker["Overlapping Text Chunker"]
    Chunker --> DB["SQLite (SQLAlchemy)\nMaterials, Chunks, Syllabus Tree, SM-2"]
    API --> RAG["Hybrid RAG Engine\n(BM25 + Dense Vector Cosine + RRF)"]
    RAG --> DB
    API --> LLM["Local LLM Client\n(Ollama / OpenAI-Compatible / Heuristic Fallback)"]
    API --> SM2["SM-2 Spaced Repetition + Bottom-Up Mastery Rollup"]
```

## Tech Stack (Lean & High-Signal)
- **Backend & Caching**: Python 3.11, FastAPI, Pydantic v2, SQLAlchemy 2, SQLite, Redis (Cache-Aside with TTL fallback)
- **AI / Retrieval**: Custom Hybrid RAG (BM25 + Dense Embeddings via Ollama `/api/embed` fused with Reciprocal Rank Fusion), Structured JSON LLM orchestration (`Ollama` Llama 3.1 / Qwen / Vision models + OpenAI-compatible + deterministic offline fallback)
- **Algorithms**: SuperMemo-2 (SM-2) Spaced Repetition scheduler, recursive adjacency-list syllabus tree with bottom-up mastery propagation
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons
- **Testing & Deployment**: `pytest` unit + integration tests, `tsc -b` + Vite production build, GitHub Actions CI, Docker Compose, Vercel Services

## Quick Start (Local Development)

Use Python 3.11 and Node.js 20. Open two PowerShell terminals at the repository root, one for each service.

### 1. Start the Backend
```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Start the Frontend
```powershell
cd frontend
npm ci
npm run dev
```
Open `http://localhost:5173`.

### 3. (Optional) Enable Full Local LLM & Vision Inference via Ollama
Install [Ollama](https://ollama.com) and pull recommended local models:
```bash
ollama pull llama3.1:8b
ollama pull nomic-embed-text
ollama pull llama3.2-vision
```
LearnMate automatically detects Ollama on `http://localhost:11434` and shows the active model and **Ollama local** at the bottom of the desktop sidebar.

### Or Launch Both With One Script (Windows PowerShell)
```powershell
.\start.ps1
```

## First Study Session
1. Open **Study desk** and import study material or use **Paste Text** to add notes.
2. Select a topic from **My Syllabus** and open **Practice** to answer a question.
3. Submit your answer to receive feedback, then check **Progress** and **Revision** for your next study session.

## Running Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Verify the Frontend Build
After installing the frontend dependencies, run `npm run build` from `frontend/` to type-check the React application and create its production bundle.

## Measured Benchmarks
Reproducible via `cd backend && python -m benchmarks.run_benchmarks`:

| Benchmark | Result |
| :--- | :--- |
| Corpus Ingestion (`101` documents, `567` chunks) | **10.14 ms/doc** mean |
| Hybrid RAG Retrieval (`BM25 + 128d Cosine + RRF`, `200` queries over `567` chunks) | **102.73 ms** mean / **149.43 ms** p95 |
| API Search Cold vs Cache-Aside (`Redis` / TTL fallback) | **1347.03 ms** cold vs **8.18 ms** cached (**164.7x** faster) |
| Top-3 Topic Retrieval Relevance (`8` topic suites) | **100.0%** (`8/8`) |

### Docker Compose (with Redis)
```bash
docker compose up --build
```

## Resume Highlights (SDE + AI Engineer)
- **Custom Hybrid RAG Pipeline (No Framework Bloat)**: Implemented overlapping document chunking, pure-Python BM25 lexical scoring, dense vector cosine similarity via local embeddings, and Reciprocal Rank Fusion (RRF) inside SQLite.
- **Privacy-First Local AI Orchestration**: Integrated Ollama native `/api/chat` and `/api/embed` endpoints with structured JSON schema enforcement, vision-model note transcription (`llama3.2-vision`), and deterministic heuristic fallback.
- **Adaptive Learning Engine**: Built an SM-2 spaced repetition scheduler with ease-factor adaptation and recursive bottom-up tree mastery propagation across hierarchical syllabus modules.
- **Full-Stack Type-Safe Engineering**: Designed normalized SQLAlchemy relational models, RESTful FastAPI endpoints with Pydantic v2 validation, and a React + TypeScript bento dashboard with automated `pytest` integration coverage.
