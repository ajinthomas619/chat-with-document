import type {
  ChatDto,
  CitationDto,
  ConfidenceLevel,
  MessageDto,
  MessageStatus
} from "@virallens/shared";
import type { PostgresPool } from "../db/pool.js";

interface IChatRow {
  id: string;
  title: string;
  created_at: Date;
}

interface IMessageRow {
  id: string;
  chat_id: string;
  role: "user" | "assistant";
  content: string;
  status: MessageStatus;
  confidence_level: ConfidenceLevel | null;
  support_summary: string | null;
  has_conflict: boolean;
  suggested_followups: string[];
  feedback: "up" | "down" | null;
  created_at: Date;
}

interface ICitationJoinedRow {
  id: string;
  message_id: string;
  marker: number;
  chunk_id: string | null;
  document_id: string | null;
  version_id: string | null;
  document_title: string | null;
  version_no: number | null;
  page_start: number;
  page_end: number;
  snippet: string | null;
}

export interface IHybridSearchChunk {
  chunkId: string;
  documentId: string;
  versionId: string;
  documentTitle: string;
  versionNo: number;
  pageStart: number;
  pageEnd: number;
  content: string;
  vectorSimilarity: number;
  hasKeywordHit: boolean;
  rrfScore: number;
}

export interface ICitationInsertInput {
  marker: number;
  chunkId: string;
  documentId: string;
  versionId: string;
  pageStart: number;
  pageEnd: number;
  snippet: string;
}

function formatVector(vec: ReadonlyArray<number>): string {
  return `[${vec.join(",")}]`;
}

export class ChatRepository {
  public constructor(private readonly db: PostgresPool) {}

  public async listChats(userId: string): Promise<ChatDto[]> {
    return this.db.withUser(userId, async (client) => {
      const rows = await client.query<IChatRow>(
        `SELECT id, title, created_at
         FROM chats
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [userId]
      );
      return rows.map((r) => ({
        id: r.id,
        title: r.title,
        createdAt: r.created_at.toISOString()
      }));
    });
  }

  public async createChat(userId: string, title: string): Promise<ChatDto> {
    return this.db.withUser(userId, async (client) => {
      const rows = await client.query<IChatRow>(
        `INSERT INTO chats (user_id, title)
         VALUES ($1, $2)
         RETURNING id, title, created_at`,
        [userId, title]
      );
      const created = rows[0];
      if (!created) {
        throw new Error("Failed to create chat");
      }
      return {
        id: created.id,
        title: created.title,
        createdAt: created.created_at.toISOString()
      };
    });
  }

  public async deleteChat(userId: string, chatId: string): Promise<boolean> {
    return this.db.withUser(userId, async (client) => {
      const rows = await client.query<{ id: string }>(
        `DELETE FROM chats WHERE id = $1 AND user_id = $2 RETURNING id`,
        [chatId, userId]
      );
      return rows.length > 0;
    });
  }

  public async listMessagesWithCitations(
    userId: string,
    chatId: string
  ): Promise<MessageDto[] | null> {
    return this.db.withUser(userId, async (client) => {
      const chatRows = await client.query<{ id: string }>(
        `SELECT id FROM chats WHERE id = $1 AND user_id = $2 LIMIT 1`,
        [chatId, userId]
      );
      if (chatRows.length === 0) {
        return null;
      }

      const messageRows = await client.query<IMessageRow>(
        `SELECT id, chat_id, role, content, status, confidence_level, support_summary,
                has_conflict, suggested_followups, feedback, created_at
         FROM messages
         WHERE chat_id = $1 AND user_id = $2
         ORDER BY created_at ASC`,
        [chatId, userId]
      );

      if (messageRows.length === 0) {
        return [];
      }

      const messageIds = messageRows.map((m) => m.id);
      // Single batched query for all citations across all messages in the chat (zero N+1).
      const citationRows = await client.query<ICitationJoinedRow>(
        `SELECT c.id,
                c.message_id,
                c.marker,
                c.chunk_id,
                c.document_id,
                c.version_id,
                d.title AS document_title,
                dv.version_no,
                c.page_start,
                c.page_end,
                c.snippet
         FROM citations c
         LEFT JOIN documents d ON d.id = c.document_id
         LEFT JOIN document_versions dv ON dv.id = c.version_id
         WHERE c.message_id = ANY($1::uuid[]) AND c.user_id = $2
         ORDER BY c.marker ASC`,
        [messageIds, userId]
      );

      const citationMap = new Map<string, CitationDto[]>();
      for (const row of citationRows) {
        const list = citationMap.get(row.message_id) ?? [];
        list.push({
          id: row.id,
          marker: row.marker,
          chunkId: row.chunk_id,
          documentId: row.document_id,
          versionId: row.version_id,
          documentTitle: row.document_title,
          versionNo: row.version_no,
          pageStart: row.page_start,
          pageEnd: row.page_end,
          snippet: row.snippet
        });
        citationMap.set(row.message_id, list);
      }

      return messageRows.map((m) => ({
        id: m.id,
        chatId: m.chat_id,
        role: m.role,
        content: m.content,
        status: m.status,
        confidenceLevel: m.confidence_level ?? null,
        supportSummary: m.support_summary ?? null,
        hasConflict: Boolean(m.has_conflict),
        suggestedFollowups: Array.isArray(m.suggested_followups) ? m.suggested_followups : [],
        feedback: m.feedback ?? null,
        citations: citationMap.get(m.id) ?? [],
        createdAt: m.created_at.toISOString()
      }));
    });
  }

  public async hybridSearchCurrentVersions(input: {
    userId: string;
    queryText: string;
    queryEmbedding: ReadonlyArray<number>;
    documentIds: ReadonlyArray<string> | null;
    limit: number;
    rrfK: number;
  }): Promise<IHybridSearchChunk[]> {
    return this.db.withUser(input.userId, async (client) => {
      const vectorLiteral = formatVector(input.queryEmbedding);
      const hasDocFilter = input.documentIds !== null && input.documentIds.length > 0;
      const docFilterArray = hasDocFilter ? [...(input.documentIds ?? [])] : [];

      interface IRrfRow {
        chunk_id: string;
        document_id: string;
        version_id: string;
        document_title: string;
        version_no: number;
        page_start: number;
        page_end: number;
        content: string;
        vector_similarity: number;
        has_keyword_hit: boolean;
        rrf_score: number;
      }

      const rows = await client.query<IRrfRow>(
        `WITH scoped_chunks AS (
           SELECT c.id,
                  c.document_id,
                  c.version_id,
                  d.title AS document_title,
                  dv.version_no,
                  c.page_start,
                  c.page_end,
                  c.content,
                  c.embedding,
                  c.tsv
           FROM chunks c
           INNER JOIN documents d ON d.id = c.document_id
           INNER JOIN document_versions dv ON dv.id = c.version_id
           WHERE c.user_id = $1
             AND d.user_id = $1
             AND d.current_version_id = c.version_id
             AND ($4::boolean = FALSE OR d.id = ANY($5::uuid[]))
         ),
         vec_top AS (
           SELECT id,
                  (1 - (embedding <=> $2::vector))::float8 AS similarity,
                  ROW_NUMBER() OVER (ORDER BY embedding <=> $2::vector ASC) AS rank_v
           FROM scoped_chunks
           ORDER BY embedding <=> $2::vector ASC
           LIMIT 30
         ),
         fts_top AS (
           SELECT id,
                  ROW_NUMBER() OVER (ORDER BY ts_rank(tsv, websearch_to_tsquery('english', $3)) DESC) AS rank_k
           FROM scoped_chunks
           WHERE tsv @@ websearch_to_tsquery('english', $3)
           LIMIT 30
         ),
         merged AS (
           SELECT COALESCE(v.id, f.id) AS chunk_id,
                  COALESCE(v.similarity, 0)::float8 AS vector_similarity,
                  (f.id IS NOT NULL) AS has_keyword_hit,
                  (COALESCE(1.0 / ($7::float8 + v.rank_v), 0.0) + COALESCE(1.0 / ($7::float8 + f.rank_k), 0.0))::float8 AS rrf_score
           FROM vec_top v
           FULL OUTER JOIN fts_top f ON f.id = v.id
         )
         SELECT s.id AS chunk_id,
                s.document_id,
                s.version_id,
                s.document_title,
                s.version_no,
                s.page_start,
                s.page_end,
                s.content,
                m.vector_similarity,
                m.has_keyword_hit,
                m.rrf_score
         FROM merged m
         INNER JOIN scoped_chunks s ON s.id = m.chunk_id
         ORDER BY m.rrf_score DESC
         LIMIT $6`,
        [
          input.userId,
          vectorLiteral,
          input.queryText,
          hasDocFilter,
          docFilterArray,
          input.limit,
          input.rrfK
        ]
      );

      return rows.map((r) => ({
        chunkId: r.chunk_id,
        documentId: r.document_id,
        versionId: r.version_id,
        documentTitle: r.document_title,
        versionNo: r.version_no,
        pageStart: r.page_start,
        pageEnd: r.page_end,
        content: r.content,
        vectorSimilarity: Number(r.vector_similarity),
        hasKeywordHit: Boolean(r.has_keyword_hit),
        rrfScore: Number(r.rrf_score)
      }));
    });
  }

  public async saveTurnWithCitations(input: {
    userId: string;
    chatId: string;
    question: string;
    answer: string;
    status: MessageStatus;
    confidenceLevel: ConfidenceLevel | null;
    supportSummary: string | null;
    hasConflict: boolean;
    suggestedFollowups: ReadonlyArray<string>;
    citations: ReadonlyArray<ICitationInsertInput>;
  }): Promise<MessageDto> {
    return this.db.withUser(input.userId, async (client) => {
      await client.query(
        `INSERT INTO messages (chat_id, user_id, role, content, status)
         VALUES ($1, $2, 'user', $3, 'ok')`,
        [input.chatId, input.userId, input.question]
      );

      const assistantRows = await client.query<IMessageRow>(
        `INSERT INTO messages (
           chat_id, user_id, role, content, status, confidence_level, support_summary, has_conflict, suggested_followups
         )
         VALUES ($1, $2, 'assistant', $3, $4, $5, $6, $7, $8::jsonb)
         RETURNING id, chat_id, role, content, status, confidence_level, support_summary, has_conflict, suggested_followups, feedback, created_at`,
        [
          input.chatId,
          input.userId,
          input.answer,
          input.status,
          input.confidenceLevel,
          input.supportSummary,
          input.hasConflict,
          JSON.stringify(input.suggestedFollowups)
        ]
      );
      const assistant = assistantRows[0];
      if (!assistant) {
        throw new Error("Failed to save assistant message");
      }

      const savedCitations: CitationDto[] = [];
      if (input.citations.length > 0) {
        const markers = input.citations.map((c) => c.marker);
        const chunkIds = input.citations.map((c) => c.chunkId);
        const docIds = input.citations.map((c) => c.documentId);
        const verIds = input.citations.map((c) => c.versionId);
        const pageStarts = input.citations.map((c) => c.pageStart);
        const pageEnds = input.citations.map((c) => c.pageEnd);
        const snippets = input.citations.map((c) => c.snippet);
        const messageIds = input.citations.map(() => assistant.id);
        const userIds = input.citations.map(() => input.userId);

        const insertedCitations = await client.query<ICitationJoinedRow>(
          `WITH inserted AS (
             INSERT INTO citations (
               message_id, user_id, marker, chunk_id, document_id, version_id, page_start, page_end, snippet
             )
             SELECT * FROM UNNEST(
               $1::uuid[],
               $2::uuid[],
               $3::int[],
               $4::uuid[],
               $5::uuid[],
               $6::uuid[],
               $7::int[],
               $8::int[],
               $9::text[]
             )
             RETURNING id, message_id, marker, chunk_id, document_id, version_id, page_start, page_end, snippet
           )
           SELECT i.*,
                  d.title AS document_title,
                  dv.version_no
           FROM inserted i
           LEFT JOIN documents d ON d.id = i.document_id
           LEFT JOIN document_versions dv ON dv.id = i.version_id
           ORDER BY i.marker ASC`,
          [
            messageIds,
            userIds,
            markers,
            chunkIds,
            docIds,
            verIds,
            pageStarts,
            pageEnds,
            snippets
          ]
        );

        for (const row of insertedCitations) {
          savedCitations.push({
            id: row.id,
            marker: row.marker,
            chunkId: row.chunk_id,
            documentId: row.document_id,
            versionId: row.version_id,
            documentTitle: row.document_title,
            versionNo: row.version_no,
            pageStart: row.page_start,
            pageEnd: row.page_end,
            snippet: row.snippet
          });
        }
      }

      return {
        id: assistant.id,
        chatId: assistant.chat_id,
        role: assistant.role,
        content: assistant.content,
        status: assistant.status,
        confidenceLevel: assistant.confidence_level ?? null,
        supportSummary: assistant.support_summary ?? null,
        hasConflict: Boolean(assistant.has_conflict),
        suggestedFollowups: Array.isArray(assistant.suggested_followups)
          ? assistant.suggested_followups
          : [],
        feedback: assistant.feedback ?? null,
        citations: savedCitations,
        createdAt: assistant.created_at.toISOString()
      };
    });
  }

  public async setMessageFeedback(
    userId: string,
    chatId: string,
    messageId: string,
    feedback: "up" | "down"
  ): Promise<boolean> {
    return this.db.withUser(userId, async (client) => {
      const rows = await client.query<{ id: string }>(
        `UPDATE messages
         SET feedback = $4
         WHERE id = $1 AND chat_id = $2 AND user_id = $3 AND role = 'assistant'
         RETURNING id`,
        [messageId, chatId, userId, feedback]
      );
      return rows.length > 0;
    });
  }
}
