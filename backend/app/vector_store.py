"""Local ChromaDB vector store backed by all-MiniLM-L6-v2 CPU embeddings."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
import chromadb
from chromadb.utils.embedding_functions import DefaultEmbeddingFunction

from app.models import DocumentInfo, KnowledgeBaseStatus, SourceCitation


EMBEDDING_MODEL_NAME = "all-MiniLM-L6-v2 (ChromaDB Default Local ONNX)"


class VectorStore:
    """Wrapper around a ChromaDB collection with cosine similarity scoring."""

    def __init__(
        self,
        persist_dir: Optional[Path] = None,
        collection_name: str = "support_knowledge_base",
        in_memory: bool = False,
    ) -> None:
        self.collection_name = collection_name
        self.embedding_fn = DefaultEmbeddingFunction()

        if in_memory:
            self.client = chromadb.EphemeralClient()
        else:
            assert persist_dir is not None, "persist_dir is required unless in_memory=True"
            persist_dir.mkdir(parents=True, exist_ok=True)
            self.client = chromadb.PersistentClient(path=str(persist_dir))

        self.collection = self._get_or_create_collection()

    def _get_or_create_collection(self):
        return self.client.get_or_create_collection(
            name=self.collection_name,
            embedding_function=self.embedding_fn,
            metadata={"hnsw:space": "cosine"},
        )

    def upsert_document(self, doc_name: str, chunks: list[str], file_type: str) -> int:
        """Replace any prior chunks for doc_name and index new chunks locally."""
        if not chunks:
            return 0

        self.delete_document(doc_name)
        now_iso = datetime.now(timezone.utc).isoformat()
        ids = [f"{doc_name}::chunk::{idx}" for idx in range(len(chunks))]
        metadatas = [
            {
                "doc_name": doc_name,
                "chunk_index": idx,
                "file_type": file_type,
                "uploaded_at": now_iso,
            }
            for idx in range(len(chunks))
        ]
        self.collection.add(ids=ids, documents=chunks, metadatas=metadatas)
        return len(chunks)

    def query(self, query_text: str, top_k: int = 4) -> list[SourceCitation]:
        """Retrieve the top-k most similar chunks with normalized cosine similarity."""
        total = self.collection.count()
        if total == 0 or not query_text.strip():
            return []

        n_results = min(top_k, total)
        raw = self.collection.query(
            query_texts=[query_text],
            n_results=n_results,
            include=["documents", "metadatas", "distances"],
        )

        docs = (raw.get("documents") or [[]])[0]
        metas = (raw.get("metadatas") or [[]])[0]
        dists = (raw.get("distances") or [[]])[0]

        citations: list[SourceCitation] = []
        for doc_text, meta, dist in zip(docs, metas, dists):
            # Chroma cosine space returns distance = 1 - cosine_similarity
            similarity = round(max(0.0, min(1.0, 1.0 - float(dist))), 4)
            citations.append(
                SourceCitation(
                    doc_name=str(meta.get("doc_name", "unknown")),
                    chunk_index=int(meta.get("chunk_index", 0)),
                    snippet=doc_text,
                    similarity=similarity,
                )
            )

        citations.sort(key=lambda c: c.similarity, reverse=True)
        return citations

    def delete_document(self, doc_name: str) -> int:
        """Remove all indexed chunks belonging to doc_name."""
        existing = self.collection.get(where={"doc_name": doc_name}, include=[])
        ids = existing.get("ids") or []
        if ids:
            self.collection.delete(ids=ids)
        return len(ids)

    def clear(self) -> None:
        """Delete and recreate the vector collection."""
        try:
            self.client.delete_collection(name=self.collection_name)
        except Exception:
            pass
        self.collection = self._get_or_create_collection()

    def get_status(self) -> KnowledgeBaseStatus:
        """Aggregate document counts and chunk counts across the collection."""
        data = self.collection.get(include=["metadatas"])
        metadatas = data.get("metadatas") or []

        grouped: dict[str, dict] = {}
        for meta in metadatas:
            name = str(meta.get("doc_name", "unknown"))
            if name not in grouped:
                grouped[name] = {
                    "doc_name": name,
                    "chunk_count": 0,
                    "file_type": str(meta.get("file_type", "md")),
                    "uploaded_at": str(meta.get("uploaded_at", "")),
                }
            grouped[name]["chunk_count"] += 1

        documents = [
            DocumentInfo(**info)
            for info in sorted(grouped.values(), key=lambda item: item["doc_name"].lower())
        ]
        return KnowledgeBaseStatus(
            document_count=len(documents),
            chunk_count=len(metadatas),
            documents=documents,
        )
