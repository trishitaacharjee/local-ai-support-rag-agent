"""Unit tests for Smart Extractive Fallback, grounding threshold, and golden evals."""

from pathlib import Path
from app.chunking import chunk_text
from app.models import SourceCitation
from app.qa_audit import run_quick_eval
from app.rag_engine import run_rag_query, synthesize_extractive_answer
from app.vector_store import VectorStore


SAMPLE_DIR = Path(__file__).resolve().parent.parent / "sample_docs"


def _build_seeded_store(tmp_path: Path) -> VectorStore:
    store = VectorStore(persist_dir=tmp_path / "chroma_eval", collection_name="test_eval_kb")
    for name in ("return_policy.md", "pricing_faq.md"):
        text = (SAMPLE_DIR / name).read_text(encoding="utf-8")
        chunks = chunk_text(text, chunk_size=650, chunk_overlap=120)
        store.upsert_document(doc_name=name, chunks=chunks, file_type="md")
    return store


def test_extractive_answer_includes_inline_citations():
    citations = [
        SourceCitation(
            doc_name="return_policy.md",
            chunk_index=0,
            snippet=(
                "## 1. 30-Day Money-Back Guarantee\n"
                "All new AcmeCloud software subscriptions and hardware starter kits are eligible "
                "for a full 100% refund within 30 calendar days of the original purchase date."
            ),
            similarity=0.78,
        )
    ]
    answer = synthesize_extractive_answer("How many days for a refund?", citations)
    assert "[return_policy.md]" in answer
    assert "30 calendar days" in answer


def test_rag_falls_back_cleanly_when_ollama_unreachable(tmp_path: Path):
    store = _build_seeded_store(tmp_path)
    resp = run_rag_query(
        query="What does the Pro Plan cost annually?",
        vector_store=store,
        preferred_mode="auto",
        ollama_base_url="http://127.0.0.1:59999",  # guaranteed closed port
    )
    assert resp.grounded is True
    assert resp.mode == "Extractive Grounded Mode"
    assert len(resp.citations) >= 1
    assert "[pricing_faq.md]" in resp.answer


def test_rag_rejects_out_of_scope_query_below_threshold(tmp_path: Path):
    store = _build_seeded_store(tmp_path)
    resp = run_rag_query(
        query="What is the secret recipe for baking chocolate chip cookies?",
        vector_store=store,
        preferred_mode="extractive",
    )
    assert resp.grounded is False
    assert resp.citations == []
    assert "could not find an answer" in resp.answer.lower()


def test_quick_eval_passes_all_golden_cases(tmp_path: Path):
    store = _build_seeded_store(tmp_path)
    report = run_quick_eval(vector_store=store, preferred_mode="extractive")
    assert report.total == 3
    assert report.passed == 3
    assert report.accuracy == 100.0
