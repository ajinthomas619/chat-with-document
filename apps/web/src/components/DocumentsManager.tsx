"use client";

import type {
  DocumentDto,
  DocumentVersionDto,
  LibrarySearchHitDto
} from "@virallens/shared";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type JSX
} from "react";
import { getWebEnv } from "@/config/env";
import { apiClient } from "@/services/api-client";

interface IDocumentsManagerProps {
  documents: DocumentDto[];
  onRefresh: () => Promise<void>;
  onAskStarterQuestion: (documentId: string, question: string) => void;
}

const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".txt", ".md"];

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "ready":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "failed":
      return "bg-red-50 text-red-700 border-red-200";
    case "superseded":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-amber-50 text-amber-700 border-amber-200";
  }
}

async function validateFileBeforeUpload(
  file: File,
  maxUploadBytes: number
): Promise<string | null> {
  if (file.size === 0) {
    return "Cannot upload an empty file (0 B).";
  }
  if (file.size > maxUploadBytes) {
    return `File is too large (${formatBytes(file.size)}). Maximum allowed size is ${formatBytes(maxUploadBytes)}.`;
  }

  const lowerName = file.name.toLowerCase();
  const matchedExt = ALLOWED_EXTENSIONS.find((ext) => lowerName.endsWith(ext));
  if (!matchedExt) {
    return `Unsupported file "${file.name}". Only PDF, DOCX, TXT, and MD files are allowed.`;
  }

  const headerBytes = new Uint8Array(await file.slice(0, 512).arrayBuffer());

  if (matchedExt === ".pdf") {
    const isPdfMagic =
      headerBytes[0] === 0x25 &&
      headerBytes[1] === 0x50 &&
      headerBytes[2] === 0x44 &&
      headerBytes[3] === 0x46 &&
      headerBytes[4] === 0x2d;
    if (!isPdfMagic) {
      return "Invalid PDF signature: file content does not match a real PDF.";
    }
    return null;
  }

  if (matchedExt === ".docx") {
    const isZipMagic =
      headerBytes[0] === 0x50 &&
      headerBytes[1] === 0x4b &&
      headerBytes[2] === 0x03 &&
      headerBytes[3] === 0x04;
    if (!isZipMagic) {
      return "Invalid DOCX signature: file content does not match a real DOCX archive.";
    }
    return null;
  }

  if (headerBytes.includes(0)) {
    return "Binary content detected inside a text/markdown file.";
  }

  const headText = new TextDecoder().decode(headerBytes).trim().toLowerCase();
  if (
    headText.startsWith("<!doctype html") ||
    headText.startsWith("<html") ||
    headText.includes("<script") ||
    headText.startsWith("<svg") ||
    headText.startsWith("#!/bin/")
  ) {
    return "Potentially harmful HTML, SVG, or script content is not allowed.";
  }

  return null;
}

export function DocumentsManager({
  documents,
  onRefresh,
  onAskStarterQuestion
}: IDocumentsManagerProps): JSX.Element {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadMode, setUploadMode] = useState<"new" | "version">("new");
  const [targetDocId, setTargetDocId] = useState<string>("");
  const [customTitle, setCustomTitle] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const [versionsDoc, setVersionsDoc] = useState<DocumentDto | null>(null);
  const [versionsList, setVersionsList] = useState<DocumentVersionDto[]>([]);
  const [expandedOverviewId, setExpandedOverviewId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<LibrarySearchHitDto[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const webEnv = getWebEnv();

  const hasPendingJobs = documents.some(
    (d) =>
      d.latestVersion?.status === "queued" || d.latestVersion?.status === "processing"
  );

  useEffect(() => {
    if (!hasPendingJobs) {
      return;
    }

    let cancelled = false;
    let attempt = 0;
    const maxPolls = 30;
    let timeoutId: number | undefined;

    const scheduleNext = (): void => {
      if (cancelled || attempt >= maxPolls) {
        return;
      }
      const delay = Math.min(15000, webEnv.pollIntervalMs * Math.pow(1.5, Math.min(attempt, 6)));
      attempt += 1;
      timeoutId = window.setTimeout(() => {
        void onRefresh().finally(scheduleNext);
      }, delay);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [hasPendingJobs, onRefresh, webEnv.pollIntervalMs]);

  async function processSelectedFile(file: File | null): Promise<void> {
    setErrorMessage(null);
    setInfoMessage(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const validationError = await validateFileBeforeUpload(file, webEnv.maxUploadBytes);
    if (validationError) {
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setErrorMessage(validationError);
      return;
    }

    setSelectedFile(file);
    const matching = documents.find(
      (doc) => doc.title.toLowerCase() === file.name.toLowerCase()
    );
    if (matching) {
      setUploadMode("version");
      setTargetDocId(matching.id);
    } else {
      setUploadMode("new");
      setCustomTitle(file.name);
    }
  }

  function handleFilePicked(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0] ?? null;
    void processSelectedFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    void processSelectedFile(file);
  }

  async function handleUpload(): Promise<void> {
    if (!selectedFile) {
      return;
    }
    setIsUploading(true);
    setErrorMessage(null);
    setInfoMessage(null);

    try {
      const res = await apiClient.uploadDocument({
        file: selectedFile,
        documentId: uploadMode === "version" && targetDocId ? targetDocId : undefined,
        title: uploadMode === "new" ? customTitle : undefined
      });
      setInfoMessage(
        res.deduplicated
          ? "Identical file already indexed in a current version (deduplicated)."
          : "Document queued for extraction, overview generation, and embedding."
      );
      setSelectedFile(null);
      setCustomTitle("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      await onRefresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchHits(null);
      return;
    }
    setIsSearching(true);
    setErrorMessage(null);
    try {
      const hits = await apiClient.searchLibrary(trimmed);
      setSearchHits(hits);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Library search failed");
    } finally {
      setIsSearching(false);
    }
  }

  async function handleOpenVersions(doc: DocumentDto): Promise<void> {
    setErrorMessage(null);
    try {
      const versions = await apiClient.listDocumentVersions(doc.id);
      setVersionsDoc(doc);
      setVersionsList(versions);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Failed to load versions");
    }
  }

  async function handleDelete(doc: DocumentDto): Promise<void> {
    if (
      !window.confirm(
        `Permanently delete "${doc.title}"? All versions, chunks, and cited snippets in chat history will be removed.`
      )
    ) {
      return;
    }
    setErrorMessage(null);
    try {
      await apiClient.deleteDocument(doc.id);
      if (versionsDoc?.id === doc.id) {
        setVersionsDoc(null);
      }
      await onRefresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Delete failed");
    }
  }

  const readyCount = documents.filter((d) => d.latestVersion?.status === "ready").length;
  const totalPagesIndexed = documents.reduce(
    (sum, d) => sum + (d.latestVersion?.pageCount ?? 0),
    0
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Library Size
          </p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">{documents.length}</p>
          <p className="mt-0.5 text-xs text-slate-500">Active documents in your vault</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Ready for Q&amp;A
          </p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">{readyCount}</p>
          <p className="mt-0.5 text-xs text-slate-500">Indexed with vector + FTS</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
            Pages Indexed
          </p>
          <p className="mt-1 text-2xl font-semibold text-indigo-700">{totalPagesIndexed}</p>
          <p className="mt-0.5 text-xs text-slate-500">Page-tracked for exact citations</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Upload Document</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Verified client &amp; server-side via magic bytes. Max size:{" "}
                <span className="font-mono font-semibold text-slate-700">25 MB</span>.
              </p>
            </div>
            <div className="flex gap-1.5 font-mono text-[11px] text-slate-600">
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5">PDF</span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5">DOCX</span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5">TXT</span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5">MD</span>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md"
            onChange={handleFilePicked}
            className="hidden"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-7 text-center transition ${
              isDragging
                ? "border-slate-900 bg-slate-100"
                : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50"
            }`}
          >
            <p className="text-sm font-medium text-slate-800">
              Drop a document here, or <span className="underline">browse files</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Auto-generates a document overview, topics, and starter questions on upload.
            </p>
          </div>

          {selectedFile && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">{selectedFile.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                  {formatBytes(selectedFile.size)} / 25.0 MB limit · signature verified
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={uploadMode}
                  onChange={(e) => setUploadMode(e.target.value as "new" | "version")}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                >
                  <option value="new">New document</option>
                  {documents.length > 0 && <option value="version">New version of existing</option>}
                </select>

                {uploadMode === "new" ? (
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Document title"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                  />
                ) : (
                  <select
                    value={targetDocId}
                    onChange={(e) => setTargetDocId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                  >
                    <option value="">Select document...</option>
                    {documents.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.title}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  disabled={isUploading || (uploadMode === "version" && !targetDocId)}
                  onClick={() => void handleUpload()}
                  className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {isUploading ? "Uploading..." : "Start indexing"}
                </button>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMessage}
            </div>
          )}
          {infoMessage && (
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              {infoMessage}
            </div>
          )}
        </section>

        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Keyword Search</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Instant full-text search across your current documents (no LLM).
            </p>
            <form onSubmit={(e) => void handleSearch(e)} className="mt-4 flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (e.target.value.trim().length === 0) {
                    setSearchHits(null);
                  }
                }}
                placeholder="Search exact terms, IDs, clauses..."
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isSearching || searchQuery.trim().length < 2}
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {isSearching ? "..." : "Search"}
              </button>
            </form>
          </div>

          {searchHits !== null && (
            <div className="mt-4 max-h-48 space-y-2 overflow-y-auto border-t border-slate-100 pt-3 text-xs">
              {searchHits.length === 0 ? (
                <p className="text-slate-500">No exact keyword matches found.</p>
              ) : (
                searchHits.map((hit) => (
                  <div
                    key={hit.chunkId}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <div className="flex items-center justify-between font-medium text-slate-900">
                      <span className="truncate">{hit.documentTitle}</span>
                      <a
                        href={apiClient.getDownloadUrl(hit.documentId, hit.pageStart)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-2 shrink-0 font-mono text-[11px] text-indigo-600 hover:underline"
                      >
                        v{hit.versionNo} · p.{hit.pageStart}
                      </a>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">{hit.snippet}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Indexed Documents ({documents.length})
          </h2>
          {hasPendingJobs && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
              Processing in background...
            </span>
          )}
        </div>

        {documents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No documents uploaded yet. Drop a PDF, DOCX, TXT, or Markdown file above to begin.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {documents.map((doc) => {
              const latest = doc.latestVersion;
              const isOverviewOpen = expandedOverviewId === doc.id;
              const progressPercent =
                latest && latest.totalPages > 0
                  ? Math.round((latest.progressPages / latest.totalPages) * 100)
                  : 0;

              return (
                <div key={doc.id} className="px-6 py-4 transition hover:bg-slate-50/70">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-slate-900">
                          {doc.title}
                        </h3>
                        {latest && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                            v{latest.versionNo}
                          </span>
                        )}
                        {latest && (
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(
                              latest.status
                            )}`}
                            title={latest.error ?? undefined}
                          >
                            {latest.status}
                          </span>
                        )}
                      </div>

                      {latest && (
                        <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-500">
                          <span>{formatBytes(latest.sizeBytes)}</span>
                          {latest.pageCount !== null && <span>{latest.pageCount} pages</span>}
                          <span>Uploaded {new Date(latest.createdAt).toLocaleString()}</span>
                        </div>
                      )}

                      {latest?.status === "processing" && latest.totalPages > 0 && (
                        <div className="mt-2 max-w-sm">
                          <div className="flex justify-between text-[11px] text-amber-800">
                            <span>
                              Extracting page {latest.progressPages} of {latest.totalPages}
                            </span>
                            <span className="font-mono">{progressPercent}%</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-amber-100">
                            <div
                              className="h-full bg-amber-500 transition-all"
                              style={{ width: `${progressPercent}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {latest?.summary && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedOverviewId(isOverviewOpen ? null : doc.id)
                          }
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700 hover:bg-indigo-100"
                        >
                          {isOverviewOpen ? "Hide overview" : "What's in this doc?"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleOpenVersions(doc)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-100"
                      >
                        Versions
                      </button>
                      <a
                        href={apiClient.getDownloadUrl(doc.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-slate-700 hover:bg-slate-100"
                      >
                        Download
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDelete(doc)}
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-red-700 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {isOverviewOpen && latest && (
                    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                      <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                        Document Overview
                      </p>
                      <p className="mt-1.5 leading-relaxed text-slate-800">{latest.summary}</p>

                      {latest.topics.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {latest.topics.map((topic) => (
                            <span
                              key={topic}
                              className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                            >
                              {topic}
                            </span>
                          ))}
                        </div>
                      )}

                      {latest.suggestedQuestions.length > 0 && (
                        <div className="mt-3 border-t border-slate-200 pt-3">
                          <p className="text-[11px] font-medium text-slate-600">
                            Suggested questions:
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {latest.suggestedQuestions.map((q) => (
                              <button
                                key={q}
                                type="button"
                                onClick={() => onAskStarterQuestion(doc.id, q)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-left text-[11px] text-slate-800 transition hover:border-slate-900"
                              >
                                {q} →
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {versionsDoc && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Version History: {versionsDoc.title}
            </h3>
            <button
              type="button"
              onClick={() => setVersionsDoc(null)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Close
            </button>
          </div>
          <ul className="mt-3 space-y-2 text-xs">
            {versionsList.map((v) => {
              const isCurrent = versionsDoc.currentVersionId === v.id;
              return (
                <li
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        v{v.versionNo}
                      </span>
                      <span className="text-slate-700">{v.filename}</span>
                      {isCurrent && (
                        <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                          CURRENT
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {new Date(v.createdAt).toLocaleString()} · {formatBytes(v.sizeBytes)}
                    </p>
                    {v.error && <p className="mt-1 text-red-700">{v.error}</p>}
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-medium ${statusBadgeClass(
                      v.status
                    )}`}
                  >
                    {v.status}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
