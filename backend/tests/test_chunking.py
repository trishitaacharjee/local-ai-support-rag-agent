"""Unit tests for document text extraction and overlap-aware chunking."""

import pytest
from app.chunking import chunk_text, extract_text_from_bytes


def test_chunk_text_empty_and_whitespace():
    assert chunk_text("") == []
    assert chunk_text("   \n\n\t  ") == []


def test_chunk_text_respects_size_and_preserves_content():
    sample = (
        "# Return Policy\n\n"
        "Customers may return any unopened hardware kit within 30 calendar days of purchase. "
        "Please retain your original order confirmation ID.\n\n"
        "## Refund Timeline\n\n"
        "Approved refunds are returned to the original payment method within 5 to 7 business days."
    )
    chunks = chunk_text(sample, chunk_size=140, chunk_overlap=30)
    assert len(chunks) >= 2
    assert all(len(c) <= 140 for c in chunks)
    joined = " ".join(chunks)
    assert "30 calendar days" in joined
    assert "5 to 7 business days" in joined


def test_chunk_text_splits_oversized_paragraph():
    long_paragraph = " ".join(f"Sentence number {i} explains policy rules." for i in range(30))
    chunks = chunk_text(long_paragraph, chunk_size=160, chunk_overlap=40)
    assert len(chunks) > 3
    assert all(len(c) <= 160 for c in chunks)


def test_extract_text_from_bytes_supports_md_and_txt_and_rejects_unknown():
    md_text = extract_text_from_bytes("policy.md", b"# Policy\nAll plans include SSL.")
    assert "All plans include SSL." in md_text

    txt_text = extract_text_from_bytes("notes.txt", b"Support hours are 9am-5pm.")
    assert "Support hours" in txt_text

    with pytest.raises(ValueError, match="Unsupported file type"):
        extract_text_from_bytes("malware.exe", b"binary")
