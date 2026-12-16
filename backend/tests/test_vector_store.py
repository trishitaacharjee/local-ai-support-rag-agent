"""Unit tests for local ChromaDB vector indexing and cosine similarity retrieval."""

from pathlib import Path
from app.chunking import chunk_text
from app.vector_store import VectorStore


SAMPLE_DIR = Path(__file__).resolve().parent.parent / "sample_docs"


def test_vector_store_indexes_queries_and_replaces(tmp_path: Path):
    store = VectorStore(persist_dir=tmp_path / "chroma", collection_name="test_kb")

    for name in ("return_policy.md", "pricing_faq.md"):
        text = (SAMPLE_DIR / name).read_text(encoding="utf-8")
        chunks = chunk_text(text, chunk_size=500, chunk_overlap=80)
        count = store.upsert_document(doc_name=name, chunks=chunks, file_type="md")
        assert count == len(chunks)

    status = store.get_status()
    assert status.document_count == 2
    assert status.chunk_count > 2

    # Upserting same doc replaces without duplicating chunks
    before_chunks = status.chunk_count
    re_chunks = chunk_text((SAMPLE_DIR / "return_policy.md").read_text(encoding="utf-8"), 500, 80)
    store.upsert_document(doc_name="return_policy.md", chunks=re_chunks, file_type="md")
    assert store.get_status().chunk_count == before_chunks

    # Refund query should retrieve return_policy.md as top match
    results = store.query("How many days do I have to get a refund?", top_k=3)
    assert len(results) == 3
    assert results[0].doc_name == "return_policy.md"
    assert results[0].similarity > 0.35

    # Pricing query should retrieve pricing_faq.md as top match
    pricing_results = store.query("How much does the Pro Plan cost per month?", top_k=3)
    assert pricing_results[0].doc_name == "pricing_faq.md"
    assert pricing_results[0].similarity > 0.35

    # Deleting one document updates counts cleanly
    removed = store.delete_document("pricing_faq.md")
    assert removed > 0
    assert store.get_status().document_count == 1
