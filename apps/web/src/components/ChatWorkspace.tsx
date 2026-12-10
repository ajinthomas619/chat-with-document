"use client";

import type { ChatDto, CitationDto, DocumentDto, MessageDto } from "@virallens/shared";
import { useEffect, useState, type FormEvent, type JSX } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CitationDrawer } from "@/components/CitationDrawer";
import { apiClient } from "@/services/api-client";

interface IChatWorkspaceProps {
  documents: DocumentDto[];
}

export function ChatWorkspace({ documents }: IChatWorkspaceProps): JSX.Element {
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

  function toggleDocumentScope(docId: string): void {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  }

  async function handleAsk(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmed = question.trim();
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
      citations: [],
      createdAt: new Date().toISOString()
    };

    setMessages((prev) => [...prev, optimisticUserMsg]);
    setQuestion("");
    setIsStreaming(true);
    setStreamingContent("");

    try {
      await apiClient.askStream({
        chatId: targetChatId,
        question: trimmed,
        documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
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
            <p className="px-1 font-semibold text-slate-500 uppercase">Chats</p>
            <ul className="mt-1.5 space-y-1">
              {chats.map((chat) => (
                <li
                  key={chat.id}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-2 ${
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
                    className="ml-2 text-slate-400 hover:text-red-600"
                    title="Delete chat"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-slate-200 pt-3">
            <p className="px-1 font-semibold text-slate-500 uppercase">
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

      <section className="flex min-w-0 flex-1 flex-col bg-slate-50">
        {errorMessage && (
          <div className="border-b border-red-200 bg-red-50 px-6 py-2 text-xs text-red-700">
            {errorMessage}
          </div>
        )}

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {messages.length === 0 && !isStreaming && (
            <div className="mx-auto mt-12 max-w-lg rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
              <h3 className="text-base font-semibold text-slate-900">Ask your documents</h3>
              <p className="mt-2 text-xs text-slate-600">
                Answers are grounded in your current document versions. Click any citation marker
                to inspect the exact page and excerpt.
              </p>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3 text-sm ${
                  msg.role === "user"
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-800 shadow-xs"
                }`}
              >
                {msg.role === "user" ? (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                ) : (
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
                      {msg.content}
                    </ReactMarkdown>

                    {msg.status === "error" && (
                      <p className="mt-2 text-xs font-medium text-amber-700">
                        Unverified — no supporting source citation was matched.
                      </p>
                    )}

                    {msg.citations.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
                        {msg.citations.map((cit) => (
                          <button
                            key={cit.id}
                            type="button"
                            onClick={() => setActiveCitation(cit)}
                            className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
                          >
                            [{cit.marker}] {cit.documentTitle ?? "Deleted"} p.{cit.pageStart}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {isStreaming && (
            <div className="flex justify-start">
              <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 shadow-xs">
                {streamingContent || "Searching documents..."}
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={(event) => void handleAsk(event)}
          className="border-t border-slate-200 bg-white p-4"
        >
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
