"use client";

import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  Database,
  FileText,
  Layers,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  clearKnowledgeBase,
  deleteDocument,
  reindexSampleDocs,
  uploadDocuments,
} from "@/lib/api";
import { KnowledgeBaseStatus } from "@/lib/types";

interface AdminTabProps {
  kbStatus: KnowledgeBaseStatus | null;
  onRefresh: () => Promise<void>;
}

export default function AdminTab({ kbStatus, onRefresh }: AdminTabProps) {
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setBusy(true);
    setError(null);
    setStatusMessage(
      `Chunking and embedding ${files.length} file(s) locally with all-MiniLM-L6-v2...`
    );

    try {
      const res = await uploadDocuments(files);
      setStatusMessage(
        `Indexed ${res.total_chunks_added} chunk(s) from ${res.processed_files.join(", ")}.`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      setStatusMessage(null);
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleReindex() {
    setBusy(true);
    setError(null);
    setStatusMessage("Clearing vector index and re-indexing bundled sample docs...");
    try {
      const res = await reindexSampleDocs();
      setStatusMessage(
        `Re-indexed ${res.total_chunks_added} chunk(s) across ${res.processed_files.join(", ")}.`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Re-index failed.");
      setStatusMessage(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleClearAll() {
    setBusy(true);
    setError(null);
    try {
      await clearKnowledgeBase();
      setStatusMessage("Knowledge base cleared. Upload documents or re-index samples.");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Clear failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDoc(docName: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteDocument(docName);
      setStatusMessage(`Removed '${docName}' from ChromaDB.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              Indexed Documents
            </div>
            <div className="text-2xl font-bold text-slate-900">
              {kbStatus?.document_count ?? 0}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              Total Vector Chunks
            </div>
            <div className="text-2xl font-bold text-slate-900">
              {kbStatus?.chunk_count ?? 0}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">
              Local Embedding Model
            </div>
            <div className="text-sm font-semibold text-slate-900">
              all-MiniLM-L6-v2 (CPU)
            </div>
          </div>
        </div>
      </div>

      {/* Upload Dropzone */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Upload Policy & FAQ Documents
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Supports <code>.pdf</code>, <code>.txt</code>, and <code>.md</code>.
              Files are chunked and embedded 100% locally in ChromaDB.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleReindex}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
              Clear & Re-index Sample Docs
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleClearAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-700 text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Knowledge Base
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            handleFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-colors ${
            dragActive
              ? "border-indigo-500 bg-indigo-50/70"
              : "border-slate-300 hover:border-indigo-400 bg-slate-50/60"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md"
            multiple
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <UploadCloud className="w-8 h-8 text-indigo-600 mx-auto mb-2.5" />
          <div className="text-sm font-medium text-slate-800">
            Click to choose files or drag and drop here
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Accepted formats: .pdf, .txt, .md (automatically chunked at 650 chars
            with 120-char overlap)
          </div>
        </div>

        {statusMessage && (
          <div className="mt-4 flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {error && (
          <div className="mt-4 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
            {error}
          </div>
        )}
      </div>

      {/* Document Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Indexed Knowledge Base Files
          </h3>
          <span className="text-xs text-slate-500">
            {kbStatus?.documents.length ?? 0} file(s)
          </span>
        </div>

        {!kbStatus || kbStatus.documents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No documents indexed yet. Upload a file or click{" "}
            <strong>Clear & Re-index Sample Docs</strong>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-semibold">Document</th>
                  <th className="px-6 py-3 font-semibold">Type</th>
                  <th className="px-6 py-3 font-semibold">Chunks</th>
                  <th className="px-6 py-3 font-semibold">Indexed At</th>
                  <th className="px-6 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kbStatus.documents.map((doc) => (
                  <tr key={doc.doc_name} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5 font-medium text-slate-900 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-indigo-600" />
                      {doc.doc_name}
                    </td>
                    <td className="px-6 py-3.5">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-mono uppercase">
                        .{doc.file_type}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-slate-700 font-medium">
                      {doc.chunk_count}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-500">
                      {doc.uploaded_at
                        ? new Date(doc.uploaded_at).toLocaleString()
                        : "—"}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteDoc(doc.doc_name)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-800 px-2.5 py-1 rounded-lg hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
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
