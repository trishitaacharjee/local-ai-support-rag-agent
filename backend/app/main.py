"""FastAPI entrypoint for the 100% local AI Customer Support RAG Agent."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from app.chunking import SUPPORTED_EXTENSIONS, chunk_text, extract_text_from_bytes
from app.config import settings
from app.models import (
    AuditEntry,
    ChatRequest,
    ChatResponse,
    FeedbackRequest,
    HealthResponse,
    IngestResponse,
    KnowledgeBaseStatus,
    QuickEvalResponse,
)
from app.qa_audit import QAAuditStore, run_quick_eval
from app.rag_engine import check_ollama_status, run_rag_query
from app.vector_store import EMBEDDING_MODEL_NAME, VectorStore


vector_store: Optional[VectorStore] = None
audit_store: Optional[QAAuditStore] = None


def index_sample_documents(store: VectorStore) -> tuple[list[str], int]:
    """Load and index the bundled sample markdown documents into ChromaDB."""
    processed: list[str] = []
    total_chunks = 0
    if not settings.sample_docs_dir.exists():
        return processed, total_chunks

    for file_path in sorted(settings.sample_docs_dir.iterdir()):
        if file_path.is_file() and file_path.suffix.lower() in SUPPORTED_EXTENSIONS:
            raw_bytes = file_path.read_bytes()
            text = extract_text_from_bytes(file_path.name, raw_bytes)
            chunks = chunk_text(
                text,
                chunk_size=settings.chunk_size,
                chunk_overlap=settings.chunk_overlap,
            )
            added = store.upsert_document(
                doc_name=file_path.name,
                chunks=chunks,
                file_type=file_path.suffix.lower().lstrip("."),
            )
            processed.append(file_path.name)
            total_chunks += added
    return processed, total_chunks


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize local ChromaDB, audit log store, and preload sample docs on first launch."""
    global vector_store, audit_store
    vector_store = VectorStore(
        persist_dir=settings.chroma_dir,
        collection_name=settings.collection_name,
    )
    audit_store = QAAuditStore(log_path=settings.audit_log_path)

    if vector_store.get_status().chunk_count == 0:
        index_sample_documents(vector_store)

    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="100% local, zero-API-key RAG Customer Support Agent powered by ChromaDB and Ollama.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _require_stores() -> tuple[VectorStore, QAAuditStore]:
    if vector_store is None or audit_store is None:
        raise HTTPException(status_code=503, detail="Backend stores are not initialized yet.")
    return vector_store, audit_store


@app.get("/api/health", response_model=HealthResponse)
def get_health() -> HealthResponse:
    """Return service health, Ollama status, and current KB counts."""
    store, _ = _require_stores()
    ollama_ok, models = check_ollama_status()
    kb = store.get_status()
    return HealthResponse(
        status="ok",
        embedding_model=EMBEDDING_MODEL_NAME,
        ollama_available=ollama_ok,
        ollama_base_url=settings.ollama_base_url,
        configured_model=settings.ollama_model,
        available_models=models,
        similarity_threshold=settings.similarity_threshold,
        kb_document_count=kb.document_count,
        kb_chunk_count=kb.chunk_count,
    )


@app.get("/api/documents", response_model=KnowledgeBaseStatus)
def list_documents() -> KnowledgeBaseStatus:
    """List all indexed documents and chunk counts."""
    store, _ = _require_stores()
    return store.get_status()


@app.post("/api/documents/upload", response_model=IngestResponse)
async def upload_documents(files: list[UploadFile] = File(...)) -> IngestResponse:
    """Extract, chunk, and embed uploaded .pdf, .txt, or .md files locally."""
    store, _ = _require_stores()
    if not files:
        raise HTTPException(status_code=400, detail="No files provided.")

    processed_files: list[str] = []
    total_chunks_added = 0

    for upload in files:
        filename = Path(upload.filename or "untitled").name
        ext = Path(filename).suffix.lower()
        if ext not in SUPPORTED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file '{filename}'. Allowed formats: .pdf, .txt, .md",
            )

        raw_bytes = await upload.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail=f"File '{filename}' is empty.")

        try:
            text = extract_text_from_bytes(filename, raw_bytes)
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Failed to parse '{filename}': {exc}",
            ) from exc

        chunks = chunk_text(
            text,
            chunk_size=settings.chunk_size,
            chunk_overlap=settings.chunk_overlap,
        )
        if not chunks:
            raise HTTPException(
                status_code=400,
                detail=f"No readable text could be extracted from '{filename}'.",
            )

        added = store.upsert_document(
            doc_name=filename,
            chunks=chunks,
            file_type=ext.lstrip("."),
        )
        processed_files.append(filename)
        total_chunks_added += added

    return IngestResponse(
        status="indexed",
        processed_files=processed_files,
        total_chunks_added=total_chunks_added,
        kb_status=store.get_status(),
    )


@app.delete("/api/documents/{doc_name}", response_model=KnowledgeBaseStatus)
def remove_document(doc_name: str) -> KnowledgeBaseStatus:
    """Delete a single document and its chunks from the vector store."""
    store, _ = _require_stores()
    removed = store.delete_document(doc_name)
    if removed == 0:
        raise HTTPException(status_code=404, detail=f"Document '{doc_name}' not found.")
    return store.get_status()


@app.post("/api/documents/reindex", response_model=IngestResponse)
def reindex_sample_documents() -> IngestResponse:
    """Clear the vector store and re-index the bundled sample documents."""
    store, _ = _require_stores()
    store.clear()
    processed, total_chunks = index_sample_documents(store)
    return IngestResponse(
        status="reindexed",
        processed_files=processed,
        total_chunks_added=total_chunks,
        kb_status=store.get_status(),
    )


@app.post("/api/documents/clear", response_model=KnowledgeBaseStatus)
def clear_knowledge_base() -> KnowledgeBaseStatus:
    """Clear all documents and chunks from the vector store."""
    store, _ = _require_stores()
    store.clear()
    return store.get_status()


@app.post("/api/chat", response_model=ChatResponse)
def chat(request: ChatRequest) -> ChatResponse:
    """Run grounded RAG retrieval, generate an answer, and log to QA audit."""
    store, qa = _require_stores()
    response = run_rag_query(
        query=request.query.strip(),
        vector_store=store,
        top_k=request.top_k,
        preferred_mode=request.preferred_mode,
        ollama_model=request.ollama_model,
    )
    qa.log_response(response)
    return response


@app.get("/api/qa/logs", response_model=list[AuditEntry])
def get_qa_logs(limit: int = 100) -> list[AuditEntry]:
    """Retrieve logged customer queries, similarity scores, latencies, and feedback."""
    _, qa = _require_stores()
    return qa.list_entries(limit=limit)


@app.post("/api/qa/logs/{audit_id}/feedback", response_model=AuditEntry)
def submit_feedback(audit_id: str, payload: FeedbackRequest) -> AuditEntry:
    """Record thumbs up or thumbs down feedback for a logged chat turn."""
    _, qa = _require_stores()
    updated = qa.set_feedback(audit_id=audit_id, feedback=payload.feedback)
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Audit entry '{audit_id}' not found.")
    return updated


@app.post("/api/qa/eval", response_model=QuickEvalResponse)
def execute_quick_eval(preferred_mode: str = "extractive") -> QuickEvalResponse:
    """Run the 3 built-in golden evaluation questions against the knowledge base."""
    store, _ = _require_stores()
    return run_quick_eval(vector_store=store, preferred_mode=preferred_mode)
