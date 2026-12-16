"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  FileText,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  User,
  X,
} from "lucide-react";
import { sendChatQuery, submitFeedback } from "@/lib/api";
import {
  ChatMessage,
  FeedbackValue,
  HealthResponse,
  PreferredMode,
  SourceCitation,
} from "@/lib/types";

const STORAGE_KEY = "local_ai_support_chat_history_v1";

const SAMPLE_PROMPTS = [
  "How many days do I have to request a full refund?",
  "How much does the Pro Plan cost annually?",
  "What payment methods do you accept?",
  "What is the secret recipe for chocolate cake?",
];

interface ChatTabProps {
  health: HealthResponse | null;
  onLogUpdated: () => void;
}

export default function ChatTab({ health, onLogUpdated }: ChatTabProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preferredMode, setPreferredMode] = useState<PreferredMode>("auto");
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [activeCitation, setActiveCitation] = useState<{
    messageId: string;
    citation: SourceCitation;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setMessages(parsed);
        }
      }
    } catch {
      // ignore corrupted local storage
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    if (health?.available_models?.length && !selectedModel) {
      if (health.available_models.includes(health.configured_model)) {
        setSelectedModel(health.configured_model);
      } else {
        setSelectedModel(health.available_models[0]);
      }
    }
  }, [health, selectedModel]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function handleSend(queryText?: string) {
    const trimmed = (queryText ?? input).trim();
    if (!trimmed || loading) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!queryText) setInput("");
    setLoading(true);

    try {
      const res = await sendChatQuery({
        query: trimmed,
        top_k: 4,
        preferred_mode: preferredMode,
        ollama_model:
          preferredMode !== "extractive" && selectedModel ? selectedModel : null,
      });

      const assistantMsg: ChatMessage = {
        id: `assistant-${res.audit_id}`,
        role: "assistant",
        content: res.answer,
        timestamp: new Date().toISOString(),
        audit_id: res.audit_id,
        mode: res.mode,
        model_used: res.model_used,
        grounded: res.grounded,
        top_similarity: res.top_similarity,
        latency_ms: res.latency_ms,
        citations: res.citations,
        feedback: null,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      onLogUpdated();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to query the local RAG backend."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleFeedback(msg: ChatMessage, value: FeedbackValue) {
    if (!msg.audit_id) return;
    try {
      await submitFeedback(msg.audit_id, value);
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, feedback: value } : m))
      );
      onLogUpdated();
    } catch {
      // non-fatal UI feedback error
    }
  }

  function handleClearChat() {
    setMessages([]);
    setActiveCitation(null);
    localStorage.removeItem(STORAGE_KEY);
  }

  const lastAssistant = [...messages]
    .reverse()
    .find((m) => m.role === "assistant");

  const activeModeLabel =
    lastAssistant?.mode ||
    (preferredMode === "extractive"
      ? "Extractive Grounded Mode"
      : health?.ollama_available
      ? "Local Ollama LLM"
      : "Extractive Grounded Mode");

  return (
    <div className="flex flex-col h-[calc(100vh-11.5rem)] min-h-[540px] bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      {/* Chat Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
              activeModeLabel === "Local Ollama LLM"
                ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                : "bg-emerald-50 text-emerald-700 border-emerald-200"
            }`}
          >
            {activeModeLabel === "Local Ollama LLM" ? (
              <Sparkles className="w-3.5 h-3.5" />
            ) : (
              <Cpu className="w-3.5 h-3.5" />
            )}
            {activeModeLabel}
          </span>

          <span className="text-xs text-slate-500">
            Threshold: {(health?.similarity_threshold ?? 0.3).toFixed(2)} cosine
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label className="text-xs font-medium text-slate-600" htmlFor="mode-select">
            Engine:
          </label>
          <select
            id="mode-select"
            value={preferredMode}
            onChange={(e) => setPreferredMode(e.target.value as PreferredMode)}
            className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="auto">Auto (Ollama → Extractive Fallback)</option>
            <option value="extractive">Extractive Grounded Mode Only</option>
            <option value="ollama">Prefer Local Ollama LLM</option>
          </select>

          {health?.ollama_available &&
            health.available_models.length > 0 &&
            preferredMode !== "extractive" && (
              <select
                aria-label="Ollama model"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {health.available_models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-rose-600 px-2.5 py-1.5 rounded-lg hover:bg-rose-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Chat
            </button>
          )}
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto py-8">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mb-4">
              <Bot className="w-6 h-6 text-indigo-600" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              AcmeCloud Local Support Assistant
            </h2>
            <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
              Ask questions about return policies, refunds, pricing plans, or any
              document uploaded in the Admin tab. Every answer is strictly
              grounded with clickable local citations.
            </p>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
              {SAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => handleSend(prompt)}
                  className="text-left text-xs font-medium text-slate-700 bg-slate-50 hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 hover:border-indigo-200 rounded-xl px-3.5 py-2.5 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              {msg.role === "assistant" && (
                <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-3xl rounded-2xl px-4 py-3 ${
                  msg.role === "user"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-50 border border-slate-200 text-slate-800 w-full"
                }`}
              >
                {msg.role === "assistant" && (
                  <div className="flex flex-wrap items-center gap-2 mb-2 pb-2 border-b border-slate-200/80">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        msg.mode === "Local Ollama LLM"
                          ? "bg-indigo-100 text-indigo-700"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {msg.mode === "Local Ollama LLM"
                        ? `Local Ollama LLM${msg.model_used ? ` (${msg.model_used})` : ""}`
                        : "Extractive Grounded Mode"}
                    </span>

                    {msg.grounded ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-green-100 text-green-700">
                        <CheckCircle2 className="w-3 h-3" />
                        Grounded ({Math.round((msg.top_similarity ?? 0) * 100)}%)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800">
                        <AlertTriangle className="w-3 h-3" />
                        Not in Knowledge Base (
                        {Math.round((msg.top_similarity ?? 0) * 100)}%)
                      </span>
                    )}

                    {typeof msg.latency_ms === "number" && (
                      <span className="text-[11px] text-slate-400 ml-auto">
                        {msg.latency_ms.toFixed(0)} ms
                      </span>
                    )}
                  </div>
                )}

                <div className="text-sm whitespace-pre-wrap leading-relaxed">
                  {msg.content}
                </div>

                {/* Clickable Source Citation Badges */}
                {msg.role === "assistant" &&
                  msg.citations &&
                  msg.citations.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-200/80">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                        Sources (click to inspect snippet)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.citations.map((citation, idx) => {
                          const isSelected =
                            activeCitation?.messageId === msg.id &&
                            activeCitation.citation.doc_name ===
                              citation.doc_name &&
                            activeCitation.citation.chunk_index ===
                              citation.chunk_index;
                          return (
                            <button
                              key={`${citation.doc_name}-${citation.chunk_index}-${idx}`}
                              type="button"
                              onClick={() =>
                                setActiveCitation(
                                  isSelected
                                    ? null
                                    : { messageId: msg.id, citation }
                                )
                              }
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                                isSelected
                                  ? "bg-indigo-600 text-white border-indigo-600"
                                  : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:text-indigo-700"
                              }`}
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{citation.doc_name}</span>
                              <span className="opacity-75">
                                #{citation.chunk_index} ·{" "}
                                {Math.round(citation.similarity * 100)}%
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {activeCitation?.messageId === msg.id && (
                        <div className="mt-2.5 p-3 rounded-xl bg-white border border-indigo-200 shadow-sm">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <div className="text-xs font-semibold text-indigo-700 flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5" />
                              {activeCitation.citation.doc_name} (Chunk #
                              {activeCitation.citation.chunk_index} · Similarity{" "}
                              {(activeCitation.citation.similarity * 100).toFixed(1)}
                              %)
                            </div>
                            <button
                              type="button"
                              aria-label="Close source snippet"
                              onClick={() => setActiveCitation(null)}
                              className="text-slate-400 hover:text-slate-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                            {activeCitation.citation.snippet}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                {/* Thumbs Up / Down Feedback */}
                {msg.role === "assistant" && msg.audit_id && (
                  <div className="mt-2.5 flex items-center gap-2">
                    <span className="text-[11px] text-slate-400">
                      Helpful?
                    </span>
                    <button
                      type="button"
                      aria-label="Thumbs up"
                      onClick={() => handleFeedback(msg, "up")}
                      className={`p-1 rounded-md border text-xs transition-colors ${
                        msg.feedback === "up"
                          ? "bg-emerald-100 border-emerald-300 text-emerald-700"
                          : "bg-white border-slate-200 text-slate-500 hover:text-emerald-600"
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Thumbs down"
                      onClick={() => handleFeedback(msg, "down")}
                      className={`p-1 rounded-md border text-xs transition-colors ${
                        msg.feedback === "down"
                          ? "bg-rose-100 border-rose-300 text-rose-700"
                          : "bg-white border-slate-200 text-slate-500 hover:text-rose-600"
                      }`}
                    >
                      <ThumbsDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {msg.role === "user" && (
                <div className="w-8 h-8 rounded-xl bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Bot className="w-4 h-4 animate-pulse" />
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
              Searching local ChromaDB index & synthesizing grounded response...
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Chat Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a customer support question (e.g., What is your 30-day refund policy?)..."
          className="flex-1 text-sm px-4 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
        >
          <Send className="w-4 h-4" />
          Send
        </button>
      </form>
    </div>
  );
}
