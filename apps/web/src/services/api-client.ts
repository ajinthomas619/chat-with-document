import type {
  ChatDto,
  ChatStreamEventDto,
  DocumentDto,
  DocumentVersionDto,
  LibrarySearchHitDto,
  MessageDto,
  UserDto
} from "@virallens/shared";

import { getWebEnv } from "@/config/env";

interface IApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

export function getApiBaseUrl(): string {
  const configured = getWebEnv().apiUrl;
  if (typeof window !== "undefined") {
    try {
      const url = new URL(configured);
      const pageHost = window.location.hostname;
      if (
        (url.hostname === "localhost" || url.hostname === "127.0.0.1") &&
        (pageHost === "localhost" || pageHost === "127.0.0.1" || pageHost === "0.0.0.0")
      ) {
        url.hostname = pageHost;
        return url.toString().replace(/\/$/, "");
      }
    } catch {
      // Fall back to configured URL.
    }
  }
  return configured;
}

export class ApiClient {
  private onUnauthorizedHandler: (() => void) | null = null;

  public constructor(private readonly baseUrlOverride?: string) {}

  public setOnUnauthorizedHandler(handler: (() => void) | null): void {
    this.onUnauthorizedHandler = handler;
  }

  private get baseUrl(): string {
    return this.baseUrlOverride ?? getApiBaseUrl();
  }

  private async parseJson<TData>(
    response: Response,
    triggerUnauthorized = true
  ): Promise<TData> {
    if (response.status === 204) {
      return {} as TData;
    }

    if (response.status === 401 && triggerUnauthorized && this.onUnauthorizedHandler) {
      this.onUnauthorizedHandler();
    }

    if (!response.ok) {
      let message = `Request failed (${response.status})`;
      try {
        const err = (await response.json()) as IApiErrorPayload;
        if (err.error?.message) {
          message = err.error.message;
        }
      } catch {
        // Ignore non-JSON error body.
      }
      throw new Error(message);
    }

    return (await response.json()) as TData;
  }

  public async register(email: string, password: string): Promise<UserDto> {
    const res = await fetch(`${this.baseUrl}/auth/register`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const data = await this.parseJson<{ user: UserDto }>(res, false);
    return data.user;
  }

  public async login(email: string, password: string): Promise<UserDto> {
    const res = await fetch(`${this.baseUrl}/auth/login`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const data = await this.parseJson<{ user: UserDto }>(res, false);
    return data.user;
  }

  public async me(): Promise<UserDto> {
    const res = await fetch(`${this.baseUrl}/auth/me`, {
      method: "GET",
      credentials: "include"
    });
    const data = await this.parseJson<{ user: UserDto }>(res);
    return data.user;
  }

  public async logout(): Promise<void> {
    const res = await fetch(`${this.baseUrl}/auth/logout`, {
      method: "POST",
      credentials: "include"
    });
    await this.parseJson<Record<string, never>>(res);
  }

  public async deleteAccount(): Promise<void> {
    const res = await fetch(`${this.baseUrl}/auth/account`, {
      method: "DELETE",
      credentials: "include"
    });
    await this.parseJson<Record<string, never>>(res);
  }

  public async listDocuments(): Promise<DocumentDto[]> {
    const res = await fetch(`${this.baseUrl}/documents`, {
      method: "GET",
      credentials: "include",
      cache: "no-store"
    });
    const data = await this.parseJson<{ documents: DocumentDto[] }>(res);
    return data.documents;
  }

  public async listDocumentVersions(documentId: string): Promise<DocumentVersionDto[]> {
    const res = await fetch(`${this.baseUrl}/documents/${documentId}/versions`, {
      method: "GET",
      credentials: "include"
    });
    const data = await this.parseJson<{ versions: DocumentVersionDto[] }>(res);
    return data.versions;
  }

  public async searchLibrary(query: string): Promise<LibrarySearchHitDto[]> {
    const res = await fetch(
      `${this.baseUrl}/documents/search?q=${encodeURIComponent(query)}`,
      {
        method: "GET",
        credentials: "include",
        cache: "no-store"
      }
    );
    const data = await this.parseJson<{ hits: LibrarySearchHitDto[] }>(res);
    return data.hits;
  }

  public async uploadDocument(input: {
    file: File;
    documentId?: string;
    title?: string;
  }): Promise<{ deduplicated: boolean; documentId: string; versionId: string }> {
    const formData = new FormData();
    formData.append("file", input.file);
    if (input.documentId) {
      formData.append("documentId", input.documentId);
    }
    if (input.title && input.title.trim().length > 0) {
      formData.append("title", input.title.trim());
    }

    const res = await fetch(`${this.baseUrl}/documents`, {
      method: "POST",
      credentials: "include",
      body: formData
    });
    return this.parseJson<{ deduplicated: boolean; documentId: string; versionId: string }>(res);
  }

  public getDownloadUrl(documentId: string, page?: number | null): string {
    const base = `${this.baseUrl}/documents/${documentId}/download`;
    return page && page > 0 ? `${base}#page=${page}` : base;
  }

  public async deleteDocument(documentId: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/documents/${documentId}`, {
      method: "DELETE",
      credentials: "include"
    });
    await this.parseJson<Record<string, never>>(res);
  }

  public async listChats(): Promise<ChatDto[]> {
    const res = await fetch(`${this.baseUrl}/chats`, {
      method: "GET",
      credentials: "include"
    });
    const data = await this.parseJson<{ chats: ChatDto[] }>(res);
    return data.chats;
  }

  public async createChat(title?: string): Promise<ChatDto> {
    const res = await fetch(`${this.baseUrl}/chats`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(title ? { title } : {})
    });
    const data = await this.parseJson<{ chat: ChatDto }>(res);
    return data.chat;
  }

  public async deleteChat(chatId: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/chats/${chatId}`, {
      method: "DELETE",
      credentials: "include"
    });
    await this.parseJson<Record<string, never>>(res);
  }

  public async listMessages(chatId: string): Promise<MessageDto[]> {
    const res = await fetch(`${this.baseUrl}/chats/${chatId}/messages`, {
      method: "GET",
      credentials: "include"
    });
    const data = await this.parseJson<{ messages: MessageDto[] }>(res);
    return data.messages;
  }

  public async askStream(input: {
    chatId: string;
    question: string;
    documentIds?: string[];
    onToken: (token: string) => void;
    onDone: (message: MessageDto) => void;
  }): Promise<void> {
    const res = await fetch(`${this.baseUrl}/chats/${input.chatId}/messages`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: input.question,
        documentIds: input.documentIds
      })
    });

    if (!res.ok || !res.body) {
      await this.parseJson<Record<string, never>>(res);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";

      for (const frame of frames) {
        const line = frame
          .split("\n")
          .find((l) => l.startsWith("data: "));
        if (!line) {
          continue;
        }
        const rawJson = line.slice(6).trim();
        if (!rawJson) {
          continue;
        }
        const event = JSON.parse(rawJson) as ChatStreamEventDto;
        if (event.type === "token") {
          input.onToken(event.token);
        } else if (event.type === "done") {
          input.onDone(event.message);
        } else if (event.type === "error") {
          throw new Error(event.message);
        }
      }
    }
  }

  public async submitFeedback(
    chatId: string,
    messageId: string,
    feedback: "up" | "down"
  ): Promise<void> {
    const res = await fetch(`${this.baseUrl}/chats/${chatId}/messages/${messageId}/feedback`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feedback })
    });
    await this.parseJson<Record<string, never>>(res);
  }
}

export const apiClient = new ApiClient();
