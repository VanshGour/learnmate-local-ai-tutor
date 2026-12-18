# LearnMate — Personalized Local AI Tutor

[![CI](https://github.com/VanshGour/learnmate-local-ai-tutor/actions/workflows/ci.yml/badge.svg)](https://github.com/VanshGour/learnmate-local-ai-tutor/actions/workflows/ci.yml)

A privacy-first, full-stack **Personalized Local AI Tutor** built for active recall, hierarchical syllabus tracking, Hybrid RAG retrieval, and SM-2 spaced repetition — keeping all study materials and learning analytics local on your machine.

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
- **Backend**: Python 3.11, FastAPI, Pydantic v2, SQLAlchemy 2, SQLite
- **AI / Retrieval**: Custom Hybrid RAG (BM25 + Dense Embeddings via Ollama `/api/embed` fused with Reciprocal Rank Fusion), Structured JSON LLM orchestration (`Ollama` Llama 3.1 / Qwen / Vision models + OpenAI-compatible + deterministic offline fallback)
- **Algorithms**: SuperMemo-2 (SM-2) Spaced Repetition scheduler, recursive adjacency-list syllabus tree with bottom-up mastery propagation
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons
- **Testing**: `pytest` unit + FastAPI integration tests, `tsc -b` + Vite production build verification

## Quick Start (Local Development)

### 1. Start the Backend
```powershell
cd backend
.\.venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```

### 2. Start the Frontend
```powershell
cd frontend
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
LearnMate automatically detects Ollama on `http://localhost:11434` and switches the header status badge to **Running locally**.

### Or Launch Both With One Script (Windows PowerShell)
```powershell
.\start.ps1
```

## Running Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

## Measured Benchmarks
Reproducible via `cd backend && python -m benchmarks.run_benchmarks`:

| Benchmark | Result |
| :--- | :--- |
| Document Chunking & SQLite Ingestion (`5` materials, `12` chunks) | **3.43 ms/doc** mean |
| Hybrid RAG Retrieval (BM25 + 128d Cosine + RRF, `80` queries) | **1.80 ms** mean / **2.41 ms** p95 |
| Retrieval Accuracy (`8` labeled CS queries) | **100.0% Hit@1** (`8/8`), **100.0% Hit@3**, **1.000 MRR@3** |
| E2E Practice Loop (Generate + Grade + SM-2 + Tree Rollup, `n=10`, offline fallback incl. Ollama probe) | **5.40 s** mean / **5.49 s** p95 |

## Resume Highlights (SDE + AI Engineer)
- **Custom Hybrid RAG Pipeline (No Framework Bloat)**: Implemented overlapping document chunking, pure-Python BM25 lexical scoring, dense vector cosine similarity via local embeddings, and Reciprocal Rank Fusion (RRF) inside SQLite.
- **Privacy-First Local AI Orchestration**: Integrated Ollama native `/api/chat` and `/api/embed` endpoints with structured JSON schema enforcement, vision-model note transcription (`llama3.2-vision`), and deterministic heuristic fallback.
- **Adaptive Learning Engine**: Built an SM-2 spaced repetition scheduler with ease-factor adaptation and recursive bottom-up tree mastery propagation across hierarchical syllabus modules.
- **Full-Stack Type-Safe Engineering**: Designed normalized SQLAlchemy relational models, RESTful FastAPI endpoints with Pydantic v2 validation, and a React + TypeScript bento dashboard with automated `pytest` integration coverage.
