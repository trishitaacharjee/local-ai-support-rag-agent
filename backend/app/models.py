"""Pydantic schemas for API requests, responses, and QA auditing."""

from typing import Literal, Optional
from pydantic import BaseModel, Field


GenerationMode = Literal["Local Ollama LLM", "Extractive Grounded Mode"]
FeedbackValue = Literal["up", "down"]


class SourceCitation(BaseModel):
    """A retrieved document chunk backing an assistant response."""

    doc_name: str
    chunk_index: int
    snippet: str
    similarity: float


class ChatRequest(BaseModel):
    """User query payload for the RAG chat endpoint."""

    query: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=4, ge=1, le=10)
    preferred_mode: Literal["auto", "ollama", "extractive"] = "auto"
    ollama_model: Optional[str] = None


class ChatResponse(BaseModel):
    """Grounded chat response with generation mode and clickable citations."""

    audit_id: str
    query: str
    answer: str
    mode: GenerationMode
    model_used: Optional[str] = None
    grounded: bool
    top_similarity: float
    threshold: float
    latency_ms: float
    citations: list[SourceCitation]


class DocumentInfo(BaseModel):
    """Summary metadata for a single ingested knowledge base document."""

    doc_name: str
    chunk_count: int
    file_type: str
    uploaded_at: str


class KnowledgeBaseStatus(BaseModel):
    """Overall vector store index statistics."""

    document_count: int
    chunk_count: int
    documents: list[DocumentInfo]


class IngestResponse(BaseModel):
    """Result of uploading and indexing one or more documents."""

    status: str
    processed_files: list[str]
    total_chunks_added: int
    kb_status: KnowledgeBaseStatus


class FeedbackRequest(BaseModel):
    """Thumbs up/down feedback payload for an audit log entry."""

    feedback: FeedbackValue


class AuditEntry(BaseModel):
    """Persisted record of a user query, retrieval metrics, and feedback."""

    audit_id: str
    timestamp: str
    query: str
    answer: str
    mode: str
    grounded: bool
    top_similarity: float
    latency_ms: float
    citations: list[SourceCitation]
    feedback: Optional[FeedbackValue] = None


class EvalCaseResult(BaseModel):
    """Result of evaluating a single golden test question against the KB."""

    id: str
    question: str
    expected_source: Optional[str] = None
    expected_keywords: list[str]
    should_be_grounded: bool
    passed: bool
    actual_grounded: bool
    top_similarity: float
    matched_sources: list[str]
    matched_keywords: list[str]
    mode: str
    latency_ms: float
    answer_preview: str


class QuickEvalResponse(BaseModel):
    """Aggregated accuracy report from running the built-in golden eval suite."""

    total: int
    passed: int
    accuracy: float
    results: list[EvalCaseResult]


class HealthResponse(BaseModel):
    """Service health and local LLM availability status."""

    status: str
    embedding_model: str
    ollama_available: bool
    ollama_base_url: str
    configured_model: str
    available_models: list[str]
    similarity_threshold: float
    kb_document_count: int
    kb_chunk_count: int
