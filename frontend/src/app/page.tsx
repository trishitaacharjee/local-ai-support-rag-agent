"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Cpu,
  Database,
  MessageSquare,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import AdminTab from "@/components/AdminTab";
import ChatTab from "@/components/ChatTab";
import QaTab from "@/components/QaTab";
import { fetchDocuments, fetchHealth, fetchQaLogs } from "@/lib/api";
import { AuditEntry, HealthResponse, KnowledgeBaseStatus } from "@/lib/types";

type ActiveTab = "chat" | "admin" | "qa";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [kbStatus, setKbStatus] = useState<KnowledgeBaseStatus | null>(null);
  const [qaLogs, setQaLogs] = useState<AuditEntry[]>([]);
  const [backendOffline, setBackendOffline] = useState(false);

  const refreshAll = useCallback(async () => {
    try {
      const [h, docs, logs] = await Promise.all([
        fetchHealth(),
        fetchDocuments(),
        fetchQaLogs(),
      ]);
      setHealth(h);
      setKbStatus(docs);
      setQaLogs(logs);
      setBackendOffline(false);
    } catch {
      setBackendOffline(true);
    }
  }, []);

  const refreshLogs = useCallback(async () => {
    try {
      const logs = await fetchQaLogs();
      setQaLogs(logs);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                AI Customer Support Agent
              </h1>
              <p className="text-xs text-slate-500">
                100% Local RAG · Zero API Keys · ChromaDB + Ollama / Extractive
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {backendOffline ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                Backend Offline (http://localhost:8000)
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                  <Cpu className="w-3.5 h-3.5 text-slate-500" />
                  {kbStatus?.document_count ?? health?.kb_document_count ?? 0}{" "}
                  Docs · {kbStatus?.chunk_count ?? health?.kb_chunk_count ?? 0}{" "}
                  Chunks
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                    health?.ollama_available
                      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {health?.ollama_available
                    ? `Ollama Ready (${health.available_models.length} model${
                        health.available_models.length === 1 ? "" : "s"
                      })`
                    : "Extractive Fallback Active"}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("chat")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "chat"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            Support Chat
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("admin")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "admin"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <Database className="w-4 h-4" />
            Admin Ingestion
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("qa")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "qa"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            QA & Audit Dashboard
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === "chat" && (
          <ChatTab health={health} onLogUpdated={refreshLogs} />
        )}
        {activeTab === "admin" && (
          <AdminTab kbStatus={kbStatus} onRefresh={refreshAll} />
        )}
        {activeTab === "qa" && (
          <QaTab logs={qaLogs} onRefreshLogs={refreshLogs} />
        )}
      </main>
    </div>
  );
}
