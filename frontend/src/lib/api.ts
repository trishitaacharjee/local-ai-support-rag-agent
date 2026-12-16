import {
  AuditEntry,
  ChatResponse,
  FeedbackValue,
  HealthResponse,
  IngestResponse,
  KnowledgeBaseStatus,
  PreferredMode,
  QuickEvalResponse,
} from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) {
        detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
      }
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health");
}

export function fetchDocuments(): Promise<KnowledgeBaseStatus> {
  return requestJson<KnowledgeBaseStatus>("/api/documents");
}

export async function uploadDocuments(files: File[]): Promise<IngestResponse> {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file);
  }
  return requestJson<IngestResponse>("/api/documents/upload", {
    method: "POST",
    body: formData,
  });
}

export function deleteDocument(docName: string): Promise<KnowledgeBaseStatus> {
  return requestJson<KnowledgeBaseStatus>(
    `/api/documents/${encodeURIComponent(docName)}`,
    { method: "DELETE" }
  );
}

export function reindexSampleDocs(): Promise<IngestResponse> {
  return requestJson<IngestResponse>("/api/documents/reindex", {
    method: "POST",
  });
}

export function clearKnowledgeBase(): Promise<KnowledgeBaseStatus> {
  return requestJson<KnowledgeBaseStatus>("/api/documents/clear", {
    method: "POST",
  });
}

export function sendChatQuery(payload: {
  query: string;
  top_k?: number;
  preferred_mode?: PreferredMode;
  ollama_model?: string | null;
}): Promise<ChatResponse> {
  return requestJson<ChatResponse>("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function fetchQaLogs(limit = 100): Promise<AuditEntry[]> {
  return requestJson<AuditEntry[]>(`/api/qa/logs?limit=${limit}`);
}

export function submitFeedback(
  auditId: string,
  feedback: FeedbackValue
): Promise<AuditEntry> {
  return requestJson<AuditEntry>(
    `/api/qa/logs/${encodeURIComponent(auditId)}/feedback`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feedback }),
    }
  );
}

export function runQuickEval(
  preferredMode: PreferredMode = "extractive"
): Promise<QuickEvalResponse> {
  return requestJson<QuickEvalResponse>(
    `/api/qa/eval?preferred_mode=${encodeURIComponent(preferredMode)}`,
    { method: "POST" }
  );
}
