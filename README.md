# Local AI Customer Support Agent (Zero-API RAG)

A 100% local, zero-API-key **AI Customer Support Agent** powered by **ChromaDB** (`all-MiniLM-L6-v2` CPU embeddings), **FastAPI**, **Next.js (App Router)**, and **Ollama** with an automatic **Smart Extractive Grounded Fallback Mode**.

Zero cloud LLM keys. Zero vector database fees. Strict citation grounding with confidence-threshold rejection.

---

## Architecture

- **Frontend:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Lucide Icons
- **Backend:** Python 3.10+, FastAPI, Pydantic v2, `pypdf`
- **Local Vector Store & Embeddings:** `ChromaDB` with `DefaultEmbeddingFunction()` (`all-MiniLM-L6-v2` running locally on CPU via ONNX Runtime) using cosine similarity (`hnsw:space = "cosine"`).
- **Answer Generation (Dual Local Mode):**
  1. **Local Ollama LLM:** Connects to `http://localhost:11434` (defaults to `llama3.2`, configurable via `OLLAMA_MODEL` or selectable in the UI).
  2. **Smart Extractive Fallback Mode:** If Ollama is offline or the configured model is unavailable, the backend automatically synthesizes a concise, strictly cited response directly from the highest-scoring sentences in the top retrieved chunks (`[doc_name]`).

---

## Core Features

1. **Document Ingestion Panel (`Admin Ingestion` Tab)**
   - Drag-and-drop or select `.pdf`, `.txt`, and `.md` company policies and FAQs.
   - Real-time chunking status, document inventory table, chunk counts, per-document removal, and one-click **Clear & Re-index Sample Docs**.
   - Pre-loads two sample documents on first launch (`backend/sample_docs/return_policy.md` and `pricing_faq.md`).

2. **Customer Support Chat (`Support Chat` Tab)**
   - Persistent browser chat history (`localStorage`) with starter questions and mode selector (`Auto`, `Extractive Grounded Mode`, or `Local Ollama LLM`).
   - Clear per-message badge showing `Local Ollama LLM` or `Extractive Grounded Mode`, similarity confidence, and latency.
   - **Strict Grounding & Clickable Citations:** Every grounded response displays clickable source badges (`doc_name · #chunk · similarity%`) that expand to show the exact retrieved text snippet. Queries below the cosine similarity threshold (`0.30`) are explicitly rejected as not found in the knowledge base.

3. **Admin Quality & Audit Dashboard (`QA & Audit Dashboard` Tab)**
   - Logs every query, retrieved chunks, top similarity score, response latency (`ms`), generation mode, and thumbs up/down feedback.
   - **Run Quick Eval:** Executes 3 built-in golden evaluation questions (refund window, Pro Plan pricing, and an out-of-scope rejection test) and reports pass/fail accuracy.

---

## Quick Start

### 1. Backend Setup (FastAPI + ChromaDB)

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

> **Note:** On the very first startup or test run, ChromaDB's `DefaultEmbeddingFunction` downloads the local `all-MiniLM-L6-v2` ONNX model (~80 MB) once and caches it locally—no API key required.

### 2. Frontend Setup (Next.js)

```powershell
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 3. Optional: Enable Local Ollama LLM

If you have [Ollama](https://ollama.com/) installed locally:

```bash
ollama pull llama3.2
ollama serve
```

You can also override defaults with environment variables in `backend/.env`:

```env
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2
SIMILARITY_THRESHOLD=0.30
```

---

## Running Unit Tests

```powershell
cd backend
.\venv\Scripts\pytest.exe -v
```

Tests cover:
- Document text extraction (`.md`, `.txt`) & overlap-aware chunking (`tests/test_chunking.py`)
- Local ChromaDB embedding, upsert idempotency, cosine similarity retrieval, and deletion (`tests/test_vector_store.py`)
- Smart Extractive Fallback citation formatting, Ollama-unreachable fallback, strict threshold rejection, and 3/3 golden eval pass (`tests/test_rag_fallback.py`)
