export type GenerationMode = "Local Ollama LLM" | "Extractive Grounded Mode";
export type PreferredMode = "auto" | "ollama" | "extractive";
export type FeedbackValue = "up" | "down";

export interface SourceCitation {
  doc_name: string;
  chunk_index: number;
  snippet: string;
  similarity: number;
}

export interface ChatResponse {
  audit_id: string;
  query: string;
  answer: string;
  mode: GenerationMode;
  model_used: string | null;
  grounded: boolean;
  top_similarity: number;
  threshold: number;
  latency_ms: number;
  citations: SourceCitation[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  audit_id?: string;
  mode?: GenerationMode;
  model_used?: string | null;
  grounded?: boolean;
  top_similarity?: number;
  latency_ms?: number;
  citations?: SourceCitation[];
  feedback?: FeedbackValue | null;
}

export interface DocumentInfo {
  doc_name: string;
  chunk_count: number;
  file_type: string;
  uploaded_at: string;
}

export interface KnowledgeBaseStatus {
  document_count: number;
  chunk_count: number;
  documents: DocumentInfo[];
}

export interface IngestResponse {
  status: string;
  processed_files: string[];
  total_chunks_added: number;
  kb_status: KnowledgeBaseStatus;
}

export interface AuditEntry {
  audit_id: string;
  timestamp: string;
  query: string;
  answer: string;
  mode: string;
  grounded: boolean;
  top_similarity: number;
  latency_ms: number;
  citations: SourceCitation[];
  feedback: FeedbackValue | null;
}

export interface EvalCaseResult {
  id: string;
  question: string;
  expected_source: string | null;
  expected_keywords: string[];
  should_be_grounded: boolean;
  passed: boolean;
  actual_grounded: boolean;
  top_similarity: number;
  matched_sources: string[];
  matched_keywords: string[];
  mode: string;
  latency_ms: number;
  answer_preview: string;
}

export interface QuickEvalResponse {
  total: number;
  passed: number;
  accuracy: number;
  results: EvalCaseResult[];
}

export interface HealthResponse {
  status: string;
  embedding_model: string;
  ollama_available: boolean;
  ollama_base_url: string;
  configured_model: string;
  available_models: string[];
  similarity_threshold: number;
  kb_document_count: number;
  kb_chunk_count: number;
}
