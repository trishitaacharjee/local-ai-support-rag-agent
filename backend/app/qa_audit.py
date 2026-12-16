"""QA audit logging, user feedback persistence, and golden test suite evaluation."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from typing import Optional

from app.models import (
    AuditEntry,
    ChatResponse,
    EvalCaseResult,
    FeedbackValue,
    QuickEvalResponse,
)
from app.rag_engine import run_rag_query
from app.vector_store import VectorStore


GOLDEN_EVAL_CASES = [
    {
        "id": "eval-refund-window",
        "question": "How many days do I have to request a full refund?",
        "expected_source": "return_policy.md",
        "expected_keywords": ["30", "refund"],
        "should_be_grounded": True,
    },
    {
        "id": "eval-pro-pricing",
        "question": "What is the price of the Pro Plan per user per month?",
        "expected_source": "pricing_faq.md",
        "expected_keywords": ["29", "24", "pro"],
        "should_be_grounded": True,
    },
    {
        "id": "eval-out-of-scope",
        "question": "What is the secret recipe for baking chocolate chip cookies?",
        "expected_source": None,
        "expected_keywords": [],
        "should_be_grounded": False,
    },
]


class QAAuditStore:
    """Thread-safe JSON-backed store for query logs and thumbs up/down feedback."""

    def __init__(self, log_path: Path) -> None:
        self.log_path = log_path
        self._lock = Lock()
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        if not self.log_path.exists():
            self._write_entries([])

    def _read_entries(self) -> list[dict]:
        try:
            raw = self.log_path.read_text(encoding="utf-8")
            data = json.loads(raw) if raw.strip() else []
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def _write_entries(self, entries: list[dict]) -> None:
        self.log_path.write_text(json.dumps(entries, indent=2), encoding="utf-8")

    def log_response(self, response: ChatResponse) -> AuditEntry:
        """Append a ChatResponse entry to the audit log."""
        entry = AuditEntry(
            audit_id=response.audit_id,
            timestamp=datetime.now(timezone.utc).isoformat(),
            query=response.query,
            answer=response.answer,
            mode=response.mode,
            grounded=response.grounded,
            top_similarity=response.top_similarity,
            latency_ms=response.latency_ms,
            citations=response.citations,
            feedback=None,
        )
        with self._lock:
            entries = self._read_entries()
            entries.insert(0, entry.model_dump())
            # Keep most recent 250 logs locally
            self._write_entries(entries[:250])
        return entry

    def set_feedback(self, audit_id: str, feedback: FeedbackValue) -> Optional[AuditEntry]:
        """Update thumbs up/down feedback for an existing audit record."""
        with self._lock:
            entries = self._read_entries()
            for item in entries:
                if item.get("audit_id") == audit_id:
                    item["feedback"] = feedback
                    self._write_entries(entries)
                    return AuditEntry(**item)
        return None

    def list_entries(self, limit: int = 100) -> list[AuditEntry]:
        """Return recent QA audit entries newest-first."""
        with self._lock:
            entries = self._read_entries()
        return [AuditEntry(**item) for item in entries[:limit]]

    def clear(self) -> None:
        """Reset all stored audit entries."""
        with self._lock:
            self._write_entries([])


def run_quick_eval(
    vector_store: VectorStore,
    preferred_mode: str = "extractive",
) -> QuickEvalResponse:
    """Execute the 3 built-in golden evaluation questions and score accuracy."""
    results: list[EvalCaseResult] = []
    passed_count = 0

    for case in GOLDEN_EVAL_CASES:
        resp = run_rag_query(
            query=case["question"],
            vector_store=vector_store,
            preferred_mode=preferred_mode,
        )
        matched_sources = sorted({c.doc_name for c in resp.citations})
        answer_lower = resp.answer.lower()
        matched_keywords = [kw for kw in case["expected_keywords"] if kw.lower() in answer_lower]

        if case["should_be_grounded"]:
            source_ok = (
                case["expected_source"] in matched_sources
                if case["expected_source"]
                else True
            )
            keyword_ok = len(matched_keywords) > 0 if case["expected_keywords"] else True
            case_passed = resp.grounded and source_ok and keyword_ok
        else:
            case_passed = not resp.grounded

        if case_passed:
            passed_count += 1

        results.append(
            EvalCaseResult(
                id=case["id"],
                question=case["question"],
                expected_source=case["expected_source"],
                expected_keywords=case["expected_keywords"],
                should_be_grounded=case["should_be_grounded"],
                passed=case_passed,
                actual_grounded=resp.grounded,
                top_similarity=resp.top_similarity,
                matched_sources=matched_sources,
                matched_keywords=matched_keywords,
                mode=resp.mode,
                latency_ms=resp.latency_ms,
                answer_preview=resp.answer[:220],
            )
        )

    total = len(results)
    accuracy = round((passed_count / total) * 100.0, 1) if total else 0.0
    return QuickEvalResponse(
        total=total,
        passed=passed_count,
        accuracy=accuracy,
        results=results,
    )
