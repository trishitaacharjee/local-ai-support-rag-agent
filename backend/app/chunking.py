"""Text extraction (.pdf, .txt, .md) and overlap-aware document chunking."""

from __future__ import annotations

import io
import re
from pathlib import Path
from pypdf import PdfReader


SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md"}


def extract_text_from_bytes(filename: str, content: bytes) -> str:
    """Extract plain UTF-8 text from .pdf, .txt, or .md file bytes."""
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported file type '{ext}'. Allowed types: {', '.join(sorted(SUPPORTED_EXTENSIONS))}"
        )

    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(content))
        pages: list[str] = []
        for idx, page in enumerate(reader.pages, start=1):
            page_text = (page.extract_text() or "").strip()
            if page_text:
                pages.append(f"[Page {idx}]\n{page_text}")
        return "\n\n".join(pages).strip()

    try:
        return content.decode("utf-8").strip()
    except UnicodeDecodeError:
        return content.decode("latin-1").strip()


def _split_long_block(block: str, chunk_size: int, chunk_overlap: int) -> list[str]:
    """Split an oversized paragraph along sentence or word boundaries with overlap."""
    sentences = re.split(r"(?<=[.!?])\s+", block.strip())
    chunks: list[str] = []
    current = ""

    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence:
            continue

        if len(sentence) > chunk_size:
            if current:
                chunks.append(current)
                current = ""
            step = max(1, chunk_size - chunk_overlap)
            for start in range(0, len(sentence), step):
                part = sentence[start : start + chunk_size].strip()
                if part:
                    chunks.append(part)
            continue

        candidate = f"{current} {sentence}".strip() if current else sentence
        if len(candidate) <= chunk_size:
            current = candidate
        else:
            if current:
                chunks.append(current)
                tail = current[-chunk_overlap:].strip() if chunk_overlap > 0 else ""
                current = f"{tail} {sentence}".strip() if tail and len(tail) + 1 + len(sentence) <= chunk_size else sentence
            else:
                current = sentence

    if current:
        chunks.append(current)
    return chunks


def chunk_text(
    text: str,
    chunk_size: int = 650,
    chunk_overlap: int = 120,
) -> list[str]:
    """Split document text into coherent, overlapping chunks for embedding retrieval."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")
    safe_overlap = max(0, min(chunk_overlap, chunk_size - 1))

    normalized = text.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not normalized:
        return []

    normalized = re.sub(r"\n{3,}", "\n\n", normalized)
    # Split on blank lines while keeping markdown section headers bound to content when possible
    raw_blocks = [b.strip() for b in normalized.split("\n\n") if b.strip()]

    # Merge tiny standalone markdown headings (e.g. "## Section") with the following block
    blocks: list[str] = []
    i = 0
    while i < len(raw_blocks):
        block = raw_blocks[i]
        if block.startswith("#") and "\n" not in block and i + 1 < len(raw_blocks):
            blocks.append(f"{block}\n{raw_blocks[i + 1]}")
            i += 2
        else:
            blocks.append(block)
            i += 1

    chunks: list[str] = []
    current = ""

    for block in blocks:
        if len(block) > chunk_size:
            if current:
                chunks.append(current)
                current = ""
            chunks.extend(_split_long_block(block, chunk_size, safe_overlap))
            continue

        candidate = f"{current}\n\n{block}".strip() if current else block
        if len(candidate) <= chunk_size:
            current = candidate
        else:
            chunks.append(current)
            if safe_overlap > 0:
                tail = current[-safe_overlap:].strip()
                # Snap tail to the first whitespace boundary so words aren't sliced mid-token
                space_idx = tail.find(" ")
                if 0 < space_idx < len(tail) - 1:
                    tail = tail[space_idx + 1 :].strip()
                candidate_with_tail = f"{tail}\n\n{block}".strip() if tail else block
                current = candidate_with_tail if len(candidate_with_tail) <= chunk_size else block
            else:
                current = block

    if current:
        chunks.append(current)

    return chunks
