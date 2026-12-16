"""RAG retrieval pipeline with local Ollama generation and Smart Extractive Fallback."""

from __future__ import annotations

import re
import time
import uuid
from typing import Optional
import httpx

from app.config import settings
from app.models import ChatResponse, GenerationMode, SourceCitation
from app.vector_store import VectorStore


STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "could", "do",
    "does", "for", "from", "get", "have", "how", "i", "if", "in", "is", "it",
    "me", "my", "of", "on", "or", "our", "please", "tell", "that", "the",
    "their", "there", "these", "they", "this", "to", "us", "was", "we", "what",
    "when", "where", "which", "who", "why", "will", "with", "would", "you", "your",
}


def _tokenize_keywords(text: str) -> set[str]:
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    return {t for t in tokens if t not in STOPWORDS and (len(t) > 1 or t.isdigit())}


def _clean_line(line: str) -> str:
    cleaned = re.sub(r"^#{1,6}\s+", "", line.strip())
    cleaned = re.sub(r"^[-*•]\s+", "", cleaned)
    cleaned = re.sub(r"^\d+\.\s+", "", cleaned)
    return cleaned.strip()


def synthesize_extractive_answer(query: str, citations: list[SourceCitation]) -> str:
    """Build a concise, strictly grounded answer directly from retrieved chunks."""
    if not citations:
        return "I could not find an answer to that question in the current knowledge base."

    query_keywords = _tokenize_keywords(query)
    has_numeric_query = any(ch.isdigit() for ch in query) or any(
        word in query.lower() for word in ("cost", "price", "fee", "many", "days", "long", "discount", "much")
    )

    scored_candidates: list[tuple[float, str, str]] = []
    seen_texts: set[str] = set()

    for citation in citations:
        # Split chunk into lines first so markdown bullet items remain intact, then sentences
        lines = [ln.strip() for ln in citation.snippet.splitlines() if ln.strip()]
        for raw_line in lines:
            if raw_line.startswith("#"):
                continue
            # Split long lines into sentences while keeping short bullets whole
            sub_parts = (
                re.split(r"(?<=[.!?])\s+", raw_line)
                if len(raw_line) > 180
                else [raw_line]
            )
            for part in sub_parts:
                cleaned = _clean_line(part)
                if len(cleaned) < 20:
                    continue
                norm_key = cleaned.lower()
                if norm_key in seen_texts:
                    continue
                seen_texts.add(norm_key)

                sent_tokens = _tokenize_keywords(cleaned)
                overlap = (
                    len(query_keywords & sent_tokens) / max(1, len(query_keywords))
                    if query_keywords
                    else 0.0
                )
                numeric_bonus = 0.08 if (has_numeric_query and re.search(r"\d", cleaned)) else 0.0
                score = (overlap * 0.55) + (citation.similarity * 0.45) + numeric_bonus
                scored_candidates.append((score, cleaned, citation.doc_name))

    if not scored_candidates:
        top = citations[0]
        fallback_snippet = " ".join(top.snippet.split())[:320].strip()
        return f"Based on the knowledge base:\n- {fallback_snippet} `[{top.doc_name}]`"

    scored_candidates.sort(key=lambda item: item[0], reverse=True)
    selected = scored_candidates[:3]

    bullets = [f"- {text} `[{doc_name}]`" for _, text, doc_name in selected]
    return "Based on our support documentation:\n" + "\n".join(bullets)


def check_ollama_status(base_url: Optional[str] = None) -> tuple[bool, list[str]]:
    """Probe the local Ollama daemon for connectivity and installed models."""
    target = (base_url or settings.ollama_base_url).rstrip("/")
    try:
        with httpx.Client(timeout=1.5) as client:
            resp = client.get(f"{target}/api/tags")
            if resp.status_code != 200:
                return False, []
            payload = resp.json()
            models = [m.get("name", "") for m in payload.get("models", []) if m.get("name")]
            return True, models
    except Exception:
        return False, []


def generate_ollama_answer(
    query: str,
    citations: list[SourceCitation],
    base_url: Optional[str] = None,
    model: Optional[str] = None,
    timeout: Optional[float] = None,
) -> Optional[str]:
    """Generate a cited answer using a local Ollama model; return None if unavailable."""
    target_url = (base_url or settings.ollama_base_url).rstrip("/")
    target_model = model or settings.ollama_model
    req_timeout = timeout or settings.ollama_timeout_seconds

    context_blocks = "\n\n".join(
        f"[Source: {c.doc_name} | Chunk #{c.chunk_index} | Similarity: {c.similarity:.2f}]\n{c.snippet}"
        for c in citations
    )
    prompt = (
        "You are a precise Customer Support AI Assistant.\n"
        "Answer the customer's question using ONLY the provided knowledge base excerpts.\n"
        "Rules:\n"
        "1. Every factual claim must be supported by the excerpts and cite the source in brackets like [filename].\n"
        "2. Never invent policies, prices, or timelines not explicitly stated in the excerpts.\n"
        "3. Keep the answer concise, helpful, and direct.\n\n"
        f"Knowledge Base Context:\n{context_blocks}\n\n"
        f"Customer Question: {query}\n\n"
        "Grounded Answer:"
    )

    try:
        with httpx.Client(timeout=req_timeout) as client:
            resp = client.post(
                f"{target_url}/api/generate",
                json={
                    "model": target_model,
                    "prompt": prompt,
                    "stream": False,
                    "options": {"temperature": 0.1},
                },
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
            text = (data.get("response") or "").strip()
            return text or None
    except Exception:
        return None


def run_rag_query(
    query: str,
    vector_store: VectorStore,
    top_k: int = 4,
    threshold: Optional[float] = None,
    preferred_mode: str = "auto",
    ollama_model: Optional[str] = None,
    ollama_base_url: Optional[str] = None,
) -> ChatResponse:
    """Execute vector retrieval, threshold grounding check, and answer synthesis."""
    start_time = time.perf_counter()
    active_threshold = settings.similarity_threshold if threshold is None else threshold
    citations = vector_store.query(query_text=query, top_k=top_k)
    top_similarity = citations[0].similarity if citations else 0.0

    # Strict grounding gate: refuse to answer when similarity is below threshold
    if not citations or top_similarity < active_threshold:
        latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
        return ChatResponse(
            audit_id=str(uuid.uuid4()),
            query=query,
            answer=(
                "I could not find an answer to that question in the current knowledge base "
                f"(highest similarity score {top_similarity:.2f} is below the {active_threshold:.2f} grounding threshold). "
                "Please rephrase your question or upload relevant documentation in the Admin tab."
            ),
            mode="Extractive Grounded Mode",
            model_used=None,
            grounded=False,
            top_similarity=top_similarity,
            threshold=active_threshold,
            latency_ms=latency_ms,
            citations=[],
        )

    min_cite_score = max(active_threshold * 0.75, 0.20)
    grounded_citations = [c for c in citations if c.similarity >= min_cite_score] or [citations[0]]

    answer_text: Optional[str] = None
    mode: GenerationMode = "Extractive Grounded Mode"
    model_used: Optional[str] = None
    target_model = ollama_model or settings.ollama_model

    if preferred_mode != "extractive":
        answer_text = generate_ollama_answer(
            query=query,
            citations=grounded_citations,
            base_url=ollama_base_url,
            model=target_model,
        )
        if answer_text:
            mode = "Local Ollama LLM"
            model_used = target_model

    if not answer_text:
        answer_text = synthesize_extractive_answer(query=query, citations=grounded_citations)
        mode = "Extractive Grounded Mode"
        model_used = None

    latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
    return ChatResponse(
        audit_id=str(uuid.uuid4()),
        query=query,
        answer=answer_text,
        mode=mode,
        model_used=model_used,
        grounded=True,
        top_similarity=top_similarity,
        threshold=active_threshold,
        latency_ms=latency_ms,
        citations=grounded_citations,
    )
