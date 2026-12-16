"use client";

import React, { useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  FlaskConical,
  Play,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from "lucide-react";
import { runQuickEval, submitFeedback } from "@/lib/api";
import {
  AuditEntry,
  FeedbackValue,
  PreferredMode,
  QuickEvalResponse,
} from "@/lib/types";

interface QaTabProps {
  logs: AuditEntry[];
  onRefreshLogs: () => Promise<void>;
}

export default function QaTab({ logs, onRefreshLogs }: QaTabProps) {
  const [evalRunning, setEvalRunning] = useState(false);
  const [evalMode, setEvalMode] = useState<PreferredMode>("extractive");
  const [evalResult, setEvalResult] = useState<QuickEvalResponse | null>(null);
  const [evalError, setEvalError] = useState<string | null>(null);

  async function handleRunEval() {
    setEvalRunning(true);
    setEvalError(null);
    try {
      const report = await runQuickEval(evalMode);
      setEvalResult(report);
    } catch (err) {
      setEvalError(
        err instanceof Error ? err.message : "Failed to run quick evaluation."
      );
    } finally {
      setEvalRunning(false);
    }
  }

  async function handleLogFeedback(auditId: string, feedback: FeedbackValue) {
    try {
      await submitFeedback(auditId, feedback);
      await onRefreshLogs();
    } catch {
      // ignore transient error
    }
  }

  const totalLogs = logs.length;
  const groundedCount = logs.filter((l) => l.grounded).length;
  const groundedRate = totalLogs
    ? Math.round((groundedCount / totalLogs) * 100)
    : 0;
  const avgLatency = totalLogs
    ? Math.round(logs.reduce((sum, l) => sum + l.latency_ms, 0) / totalLogs)
    : 0;
  const upVotes = logs.filter((l) => l.feedback === "up").length;
  const downVotes = logs.filter((l) => l.feedback === "down").length;

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-indigo-600" />
            Queries Logged
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {totalLogs}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Grounded Rate
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {groundedRate}%
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            Avg Latency
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {avgLatency} ms
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            User Feedback
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1 flex items-center gap-3">
            <span className="text-emerald-700">👍 {upVotes}</span>
            <span className="text-rose-600">👎 {downVotes}</span>
          </div>
        </div>
      </div>

      {/* Golden Quick Eval Panel */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-indigo-600" />
              Golden Test Suite Evaluation
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Runs 3 built-in golden questions (refund policy, Pro Plan pricing,
              and out-of-scope rejection) against the live vector index.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <select
              aria-label="Evaluation generation mode"
              value={evalMode}
              onChange={(e) => setEvalMode(e.target.value as PreferredMode)}
              className="text-xs bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-700"
            >
              <option value="extractive">Extractive Grounded Mode</option>
              <option value="auto">Auto (Ollama → Extractive)</option>
            </select>

            <button
              type="button"
              disabled={evalRunning}
              onClick={handleRunEval}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              {evalRunning ? "Running Eval..." : "Run Quick Eval"}
            </button>
          </div>
        </div>

        {evalError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 mb-4">
            {evalError}
          </div>
        )}

        {evalResult && (
          <div className="space-y-4">
            <div
              className={`flex items-center justify-between px-4 py-3 rounded-xl border ${
                evalResult.passed === evalResult.total
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-amber-50 border-amber-200 text-amber-800"
              }`}
            >
              <div className="text-sm font-semibold">
                Quick Eval Accuracy: {evalResult.passed}/{evalResult.total}{" "}
                Passed ({evalResult.accuracy}%)
              </div>
              <span className="text-xs font-medium">
                {evalResult.passed === evalResult.total
                  ? "All Golden Checks Passed"
                  : "Attention Needed"}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {evalResult.results.map((item) => (
                <div
                  key={item.id}
                  className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          item.passed
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {item.passed ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <XCircle className="w-3 h-3" />
                        )}
                        {item.passed ? "PASS" : "FAIL"}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Sim: {(item.top_similarity * 100).toFixed(0)}% ·{" "}
                        {item.latency_ms.toFixed(0)} ms
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-slate-900 mb-1.5">
                      {item.question}
                    </div>
                    <p className="text-[11px] text-slate-600 line-clamp-3">
                      {item.answer_preview}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-500 space-y-0.5">
                    <div>
                      Expected:{" "}
                      {item.should_be_grounded
                        ? item.expected_source || "Grounded"
                        : "Reject (Out of Scope)"}
                    </div>
                    <div>
                      Sources:{" "}
                      {item.matched_sources.length > 0
                        ? item.matched_sources.join(", ")
                        : "None"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Audit Log Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Query & Retrieval Audit Log
          </h3>
          <span className="text-xs text-slate-500">
            Most recent {logs.length} interaction(s)
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No queries logged yet. Ask a question in the Support Chat tab to see
            live retrieval telemetry here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Query & Answer</th>
                  <th className="px-4 py-3 font-semibold">Mode</th>
                  <th className="px-4 py-3 font-semibold">Similarity</th>
                  <th className="px-4 py-3 font-semibold">Latency</th>
                  <th className="px-4 py-3 font-semibold">Retrieved Chunks</th>
                  <th className="px-4 py-3 font-semibold text-right">
                    Feedback
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((entry) => (
                  <tr key={entry.audit_id} className="hover:bg-slate-50/70 align-top">
                    <td className="px-4 py-3.5 max-w-md">
                      <div className="font-semibold text-slate-900">
                        {entry.query}
                      </div>
                      <div className="text-slate-600 mt-1 line-clamp-2">
                        {entry.answer}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">
                        {new Date(entry.timestamp).toLocaleString()}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          entry.mode === "Local Ollama LLM"
                            ? "bg-indigo-100 text-indigo-700"
                            : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {entry.mode}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-semibold ${
                            entry.grounded
                              ? "text-emerald-700"
                              : "text-amber-700"
                          }`}
                        >
                          {(entry.top_similarity * 100).toFixed(0)}%
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {entry.grounded ? "Grounded" : "Rejected"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-slate-700">
                      {entry.latency_ms.toFixed(0)} ms
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      {entry.citations.length === 0 ? (
                        <span className="text-slate-400">None (below threshold)</span>
                      ) : (
                        <div className="space-y-1">
                          {entry.citations.map((c, idx) => (
                            <div
                              key={`${entry.audit_id}-c-${idx}`}
                              className="bg-slate-100 rounded-md px-2 py-1 text-[11px] text-slate-700"
                            >
                              <span className="font-semibold">{c.doc_name}</span>{" "}
                              #{c.chunk_index} ({Math.round(c.similarity * 100)}%)
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Rate helpful"
                          onClick={() => handleLogFeedback(entry.audit_id, "up")}
                          className={`p-1.5 rounded-md border ${
                            entry.feedback === "up"
                              ? "bg-emerald-100 border-emerald-300 text-emerald-700"
                              : "bg-white border-slate-200 text-slate-400 hover:text-emerald-600"
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Rate unhelpful"
                          onClick={() =>
                            handleLogFeedback(entry.audit_id, "down")
                          }
                          className={`p-1.5 rounded-md border ${
                            entry.feedback === "down"
                              ? "bg-rose-100 border-rose-300 text-rose-700"
                              : "bg-white border-slate-200 text-slate-400 hover:text-rose-600"
                          }`}
                        >
                          <ThumbsDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
