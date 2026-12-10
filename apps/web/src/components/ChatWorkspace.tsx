"use client";

import type { ChatDto, CitationDto, DocumentDto, MessageDto } from "@virallens/shared";
import { useCallback, useEffect, useState, type FormEvent, type JSX } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CitationDrawer } from "@/components/CitationDrawer";
import { apiClient } from "@/services/api-client";

export interface IPendingQuestion {
  documentId: string;
  question: string;
}

interface IChatWorkspaceProps {
  documents: DocumentDto[];
  pendingQuestion: IPendingQuestion | null;
  onConsumePendingQuestion: () => void;
}

function confidenceBadgeClass(level: string | null): string {
  switch (level) {
    case "strong":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "moderate":
      return "border-sky-200 bg-sky-50 text-sky-800";
    default:
      return "border-amber-200 bg-amber-50 text-amber-800";
  }
}

function sanitizeAnswerForDisplay(raw: string): string {
  return raw
    .replace(/^\[CONFLICT\]\s*/i, "")
    .replace(/<followups>[\s\S]*?(<\/followups>|$)/i, "")
    .replace(/\s*\[\d+\]/g, "")
    .replace(/:\s*\*\s+/g, ":\n- ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
}

function exportChatAsMarkdown(
  chatTitle: string,
  messages: ReadonlyArray<MessageDto>
): void {
  const lines: string[] = [`# ${chatTitle}`, ""];
  for (const msg of messages) {
    lines.push(msg.role === "user" ? `## Question` : `## Answer`);
    if (msg.supportSummary) {
      lines.push(`*${msg.supportSummary}*`);
    }
    lines.push("", msg.content, "");
    if (msg.citations.length > 0) {
      lines.push("**Sources:**");
      for (const c of msg.citations) {
        const docName = c.documentTitle ?? "Deleted document";
        const ver = c.versionNo !== null ? `v${c.versionNo}` : "v—";
        lines.push(`- [${c.marker}] ${docName} (${ver}, p.${c.pageStart ?? "—"})`);
      }
      lines.push("");
    }
  }

  const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${chatTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "chat"}.md`;
  link.click();
  URL.revokeObjectURL(url);
}

export function ChatWorkspace({
  documents,
  pendingQuestion,
  onConsumePendingQuestion
}: IChatWorkspaceProps): JSX.Element {
  const [chats, setChats] = useState<ChatDto[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [question, setQuestion] = useState("");
  const [streamingContent, setStreamingContent] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeCitation, setActiveCitation] = useState<CitationDto | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const readyDocuments = documents.filter((d) => d.currentVersionId !== null);
  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;

  useEffect(() => {
    apiClient
      .listChats()
      .then((loaded) => {
        setChats(loaded);
        if (loaded[0]) {
          setActiveChatId(loaded[0].id);
        }
      })
      .catch((error) => {
        setErrorMessage(error instanceof Error ? error.message : "Failed to load chats");
      });
  }, []);

  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      return;
    }
    apiClient
      .listMessages(activeChatId)
      .then((loaded) => {
        setMessages(loaded);
        setActiveCitation(null);
      })
      .catch((error) => {
        setErrorMessage(error instanceof Error ? error.message : "Failed to load messages");
      });
  }, [activeChatId]);

  const sendQuestion = useCallback(
    async (rawQuestion: string, scopeOverride?: string[]): Promise<void> => {
      const trimmed = rawQuestion.trim();
      if (!trimmed || isStreaming) {
        return;
      }

      setErrorMessage(null);
      let targetChatId = activeChatId;

      if (!targetChatId) {
        const created = await apiClient.createChat(trimmed.slice(0, 60));
        setChats((prev) => [created, ...prev]);
        setActiveChatId(created.id);
        targetChatId = created.id;
      }

      const optimisticUserMsg: MessageDto = {
        id: `temp-${Date.now()}`,
        chatId: targetChatId,
        role: "user",
        content: trimmed,
        status: "ok",
        confidenceLevel: null,
        supportSummary: null,
        hasConflict: false,
        suggestedFollowups: [],
        feedback: null,
        citations: [],
        createdAt: new Date().toISOString()
      };

      setMessages((prev) => [...prev, optimisticUserMsg]);
      setQuestion("");
      setIsStreaming(true);
      setStreamingContent("");

      const effectiveScope = scopeOverride ?? selectedDocIds;

      try {
        await apiClient.askStream({
          chatId: targetChatId,
          question: trimmed,
          documentIds: effectiveScope.length > 0 ? effectiveScope : undefined,
          onToken: (token) => {
            setStreamingContent((prev) => prev + token);
          },
          onDone: (finalMessage) => {
            setStreamingContent("");
            setMessages((prev) => [...prev, finalMessage]);
          }
        });
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "Failed to stream answer");
        setStreamingContent("");
      } finally {
        setIsStreaming(false);
      }
    },
    [activeChatId, isStreaming, selectedDocIds]
  );

  useEffect(() => {
    if (!pendingQuestion) {
      return;
    }
    const { documentId, question: q } = pendingQuestion;
    onConsumePendingQuestion();
    setSelectedDocIds([documentId]);
    void sendQuestion(q, [documentId]);
  }, [pendingQuestion, onConsumePendingQuestion, sendQuestion]);

  async function handleNewChat(): Promise<void> {
    setErrorMessage(null);
    try {
      const created = await apiClient.createChat();
      setChats((prev) => [created, ...prev]);
      setActiveChatId(created.id);
      setMessages([]);
      setActiveCitation(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Failed to create chat");
    }
  }

  async function handleDeleteChat(chatId: string): Promise<void> {
    setErrorMessage(null);
    try {
      await apiClient.deleteChat(chatId);
      setChats((prev) => {
        const remaining = prev.filter((c) => c.id !== chatId);
        if (activeChatId === chatId) {
          setActiveChatId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Failed to delete chat");
    }
  }

  async function handleFeedback(messageId: string, feedback: "up" | "down"): Promise<void> {
    if (!activeChatId) {
      return;
    }
    try {
      await apiClient.submitFeedback(activeChatId, messageId, feedback);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, feedback } : m))
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Failed to save feedback");
    }
  }

  function toggleDocumentScope(docId: string): void {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void sendQuestion(question);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <aside className="flex w-full flex-col border-b border-slate-200 bg-white lg:w-72 lg:border-r lg:border-b-0">
        <div className="border-b border-slate-200 p-4">
          <button
            type="button"
            onClick={() => void handleNewChat()}
            className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
          >
            + New conversation
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
          <div>
            <p className="px-1 font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              Conversations
            </p>
            <ul className="mt-1.5 space-y-1">
              {chats.map((chat) => (
                <li
                  key={chat.id}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-2 transition ${
                    activeChatId === chat.id
                      ? "bg-slate-900 font-medium text-white"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveChatId(chat.id)}
                    className="flex-1 truncate text-left"
                  >
                    {chat.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteChat(chat.id)}
                    className="ml-2 text-slate-400 hover:text-red-500"
                    title="Delete chat"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-slate-200 pt-3">
            <p className="px-1 font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
              Document Scope ({selectedDocIds.length === 0 ? "All" : selectedDocIds.length})
            </p>
            {readyDocuments.length === 0 ? (
              <p className="mt-1.5 px-1 text-slate-500">No indexed documents yet.</p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {readyDocuments.map((doc) => (
                  <li key={doc.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={selectedDocIds.includes(doc.id)}
                        onChange={() => toggleDocumentScope(doc.id)}
                        className="rounded border-slate-300"
                      />
                      <span className="truncate text-slate-700">{doc.title}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col bg-[#F7F7F5]">
        {messages.length > 0 && (
          <div className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-2.5 text-xs">
            <span className="truncate font-semibold text-slate-800">
              {activeChat?.title ?? "Conversation"}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportChatAsMarkdown(activeChat?.title ?? "conversation", messages)
                }
                className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-100"
              >
                Export .md
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-100"
              >
                Print / PDF
              </button>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="border-b border-red-200 bg-red-50 px-6 py-2 text-xs text-red-700">
            {errorMessage}
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {messages.length === 0 && !isStreaming && (
            <div className="mx-auto mt-12 max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
              <h3 className="text-base font-semibold text-slate-900">Ask your documents</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Every answer shows a confidence indicator, detects conflicting sources, and links
                inline citations directly to the highlighted passage and PDF page.
              </p>
            </div>
          )}

          {messages.map((msg, idx) => {
            const isLatestAssistant =
              msg.role === "assistant" && idx === messages.length - 1 && !isStreaming;

            return (
              <div
                key={msg.id}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-2xl rounded-2xl px-4 py-3.5 text-sm ${
                    msg.role === "user"
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-white text-slate-800 shadow-xs"
                  }`}
                >
                  {msg.role === "user" ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <div>
                      {(msg.supportSummary || msg.hasConflict) && (
                        <div className="mb-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {msg.supportSummary && (
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 font-medium ${confidenceBadgeClass(
                                msg.confidenceLevel
                              )}`}
                            >
                              {msg.supportSummary}
                            </span>
                          )}
                          {msg.hasConflict && (
                            <span className="inline-flex rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-800">
                              Conflicting sources detected
                            </span>
                          )}
                        </div>
                      )}

                      <div className="prose prose-sm max-w-none text-slate-800">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          disallowedElements={["img", "script", "iframe"]}
                          components={{
                            a: ({ href, children }) => (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                className="text-indigo-600 underline"
                              >
                                {children}
                              </a>
                            )
                          }}
                        >
                          {sanitizeAnswerForDisplay(msg.content)}
                        </ReactMarkdown>
                      </div>

                      {msg.status === "error" && (
                        <p className="mt-2 text-xs font-medium text-amber-700">
                          Unverified — no supporting source citation was matched.
                        </p>
                      )}

                      {msg.citations.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                          {msg.citations.map((cit) => (
                            <button
                              key={cit.id}
                              type="button"
                              onClick={() => setActiveCitation(cit)}
                              className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-800 transition hover:bg-indigo-100"
                            >
                              [{cit.marker}] {cit.documentTitle ?? "Deleted"}{" "}
                              {cit.versionNo !== null ? `v${cit.versionNo}` : ""} · p.
                              {cit.pageStart}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                        <span>Was this answer helpful?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleFeedback(msg.id, "up")}
                            className={`rounded border px-2 py-0.5 transition ${
                              msg.feedback === "up"
                                ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                                : "border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            👍 Helpful
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleFeedback(msg.id, "down")}
                            className={`rounded border px-2 py-0.5 transition ${
                              msg.feedback === "down"
                                ? "border-rose-300 bg-rose-50 text-rose-700"
                                : "border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            👎 Needs work
                          </button>
                        </div>
                      </div>

                      {isLatestAssistant && msg.suggestedFollowups.length > 0 && (
                        <div className="mt-3 border-t border-slate-100 pt-2.5">
                          <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                            Suggested Follow-ups
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {msg.suggestedFollowups.map((followup) => (
                              <button
                                key={followup}
                                type="button"
                                onClick={() => void sendQuestion(followup)}
                                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-xs text-slate-700 transition hover:border-slate-900 hover:bg-white"
                              >
                                {followup} →
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isStreaming && (
            <div className="flex justify-start">
              <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 shadow-xs">
                {sanitizeAnswerForDisplay(streamingContent) || "Searching documents..."}
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleFormSubmit} className="border-t border-slate-200 bg-white p-4">
          <div className="mx-auto flex max-w-4xl gap-3">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              disabled={isStreaming}
              placeholder="Ask a question about your documents..."
              className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={isStreaming || question.trim().length === 0}
              className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {isStreaming ? "Streaming..." : "Ask"}
            </button>
          </div>
        </form>
      </section>

      <CitationDrawer citation={activeCitation} onClose={() => setActiveCitation(null)} />
    </div>
  );
}
