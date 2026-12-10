import type { ChatDto, MessageDto, MessageStatus } from "@virallens/shared";
import type { IEmbedder, ILlmProvider, ILlmSourceContext } from "../providers/ai.provider.js";
import {
  ChatRepository,
  type ICitationInsertInput,
  type IHybridSearchChunk
} from "../repositories/chat.repository.js";
import { NotFoundError } from "../utils/app-error.js";

export function validateAndStripCitationMarkers(
  rawAnswer: string,
  validMarkers: ReadonlySet<number>
): { cleanedText: string; usedMarkers: number[]; hasInvalidMarker: boolean } {
  let hasInvalidMarker = false;
  const usedSet = new Set<number>();

  const cleanedText = rawAnswer.replace(/\[(\d+)\]/g, (fullMatch, numStr: string) => {
    const marker = Number.parseInt(numStr, 10);
    if (validMarkers.has(marker)) {
      usedSet.add(marker);
      return fullMatch;
    }
    hasInvalidMarker = true;
    return "";
  });

  return {
    cleanedText: cleanedText.replace(/[ \t]{2,}/g, " ").trim(),
    usedMarkers: [...usedSet].sort((a, b) => a - b),
    hasInvalidMarker
  };
}

export class ChatService {
  public constructor(
    private readonly chatRepo: ChatRepository,
    private readonly embedder: IEmbedder,
    private readonly llm: ILlmProvider,
    private readonly minSimilarity: number,
    private readonly topK: number,
    private readonly rrfK: number,
    private readonly defaultChatTitle: string
  ) {}

  public async listChats(userId: string): Promise<ChatDto[]> {
    return this.chatRepo.listChats(userId);
  }

  public async createChat(userId: string, title?: string): Promise<ChatDto> {
    return this.chatRepo.createChat(userId, title?.trim() || this.defaultChatTitle);
  }

  public async deleteChat(userId: string, chatId: string): Promise<void> {
    const deleted = await this.chatRepo.deleteChat(userId, chatId);
    if (!deleted) {
      throw new NotFoundError("Chat not found");
    }
  }

  public async getMessages(userId: string, chatId: string): Promise<MessageDto[]> {
    const messages = await this.chatRepo.listMessagesWithCitations(userId, chatId);
    if (messages === null) {
      throw new NotFoundError("Chat not found");
    }
    return messages;
  }

  public async askStream(input: {
    userId: string;
    chatId: string;
    question: string;
    documentIds: ReadonlyArray<string> | null;
    onToken: (token: string) => void;
  }): Promise<MessageDto> {
    const existing = await this.chatRepo.listMessagesWithCitations(input.userId, input.chatId);
    if (existing === null) {
      throw new NotFoundError("Chat not found");
    }

    const embeddings = await this.embedder.embedBatch([input.question]);
    const queryEmbedding = embeddings[0];
    if (!queryEmbedding) {
      throw new Error("Failed to embed question");
    }

    const hits = await this.chatRepo.hybridSearchCurrentVersions({
      userId: input.userId,
      queryText: input.question,
      queryEmbedding,
      documentIds: input.documentIds,
      limit: this.topK,
      rrfK: this.rrfK
    });

    const bestVectorSim = hits.reduce(
      (max, hit) => Math.max(max, hit.vectorSimilarity),
      0
    );
    const hasAnyKeywordHit = hits.some((h) => h.hasKeywordHit);

    if (hits.length === 0 || (bestVectorSim < this.minSimilarity && !hasAnyKeywordHit)) {
      const abstainText =
        "I couldn't find this in your documents. Try uploading the relevant source or rephrasing your question.";
      input.onToken(abstainText);
      const citations = this.buildCitationsFromHits(hits.slice(0, 3));
      return this.chatRepo.saveTurnWithCitations({
        userId: input.userId,
        chatId: input.chatId,
        question: input.question,
        answer: abstainText,
        status: "abstained",
        citations
      });
    }

    const sources: ILlmSourceContext[] = hits.map((hit, idx) => ({
      marker: idx + 1,
      documentTitle: hit.documentTitle,
      versionNo: hit.versionNo,
      pageStart: hit.pageStart,
      pageEnd: hit.pageEnd,
      content: hit.content
    }));

    const rawAnswer = await this.llm.streamAnswer(
      input.question,
      sources,
      input.onToken
    );

    if (rawAnswer.trim() === "NOT_FOUND") {
      const abstainText =
        "I couldn't find this in your documents. Check the closest matching sources if needed.";
      const citations = this.buildCitationsFromHits(hits.slice(0, 3));
      return this.chatRepo.saveTurnWithCitations({
        userId: input.userId,
        chatId: input.chatId,
        question: input.question,
        answer: abstainText,
        status: "abstained",
        citations
      });
    }

    const validMarkers = new Set(sources.map((s) => s.marker));
    const validated = validateAndStripCitationMarkers(rawAnswer, validMarkers);
    const status: MessageStatus = validated.usedMarkers.length === 0 ? "error" : "ok";
    const citedHits = validated.usedMarkers
      .map((marker) => {
        const hit = hits[marker - 1];
        return hit ? { marker, hit } : null;
      })
      .filter((entry): entry is { marker: number; hit: IHybridSearchChunk } => entry !== null);

    const citations: ICitationInsertInput[] = citedHits.map(({ marker, hit }) => ({
      marker,
      chunkId: hit.chunkId,
      documentId: hit.documentId,
      versionId: hit.versionId,
      pageStart: hit.pageStart,
      pageEnd: hit.pageEnd,
      snippet: hit.content.slice(0, 600)
    }));

    return this.chatRepo.saveTurnWithCitations({
      userId: input.userId,
      chatId: input.chatId,
      question: input.question,
      answer: validated.cleanedText,
      status,
      citations
    });
  }

  private buildCitationsFromHits(
    hits: ReadonlyArray<IHybridSearchChunk>
  ): ICitationInsertInput[] {
    return hits.map((hit, idx) => ({
      marker: idx + 1,
      chunkId: hit.chunkId,
      documentId: hit.documentId,
      versionId: hit.versionId,
      pageStart: hit.pageStart,
      pageEnd: hit.pageEnd,
      snippet: hit.content.slice(0, 400)
    }));
  }
}
