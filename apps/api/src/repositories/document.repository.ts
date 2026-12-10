import type {
  DocumentDto,
  DocumentVersionDto,
  DocumentVersionStatus,
  LibrarySearchHitDto
} from "@virallens/shared";
import type { PostgresPool } from "../db/pool.js";

interface IDocumentJoinedRow {
  id: string;
  title: string;
  current_version_id: string | null;
  created_at: Date;
  updated_at: Date;
  v_id: string | null;
  v_version_no: number | null;
  v_filename: string | null;
  v_mime: string | null;
  v_size_bytes: number | null;
  v_status: DocumentVersionStatus | null;
  v_error: string | null;
  v_page_count: number | null;
  v_progress_pages: number | null;
  v_total_pages: number | null;
  v_summary: string | null;
  v_topics: string[] | null;
  v_suggested_questions: string[] | null;
  v_created_at: Date | null;
}

interface IVersionRow {
  id: string;
  document_id: string;
  version_no: number;
  filename: string;
  mime: string;
  size_bytes: number;
  storage_key: string | null;
  status: DocumentVersionStatus;
  error: string | null;
  page_count: number | null;
  progress_pages: number;
  total_pages: number;
  summary: string | null;
  topics: string[];
  suggested_questions: string[];
  created_at: Date;
}

function mapVersionRow(row: IVersionRow): DocumentVersionDto {
  return {
    id: row.id,
    documentId: row.document_id,
    versionNo: row.version_no,
    filename: row.filename,
    mime: row.mime,
    sizeBytes: row.size_bytes,
    status: row.status,
    error: row.error,
    pageCount: row.page_count,
    progressPages: row.progress_pages ?? 0,
    totalPages: row.total_pages ?? 0,
    summary: row.summary ?? null,
    topics: Array.isArray(row.topics) ? row.topics : [],
    suggestedQuestions: Array.isArray(row.suggested_questions) ? row.suggested_questions : [],
    createdAt: row.created_at.toISOString()
  };
}

function mapJoinedDocument(row: IDocumentJoinedRow): DocumentDto {
  const latestVersion: DocumentVersionDto | null =
    row.v_id &&
    row.v_version_no !== null &&
    row.v_filename &&
    row.v_mime &&
    row.v_size_bytes !== null &&
    row.v_status &&
    row.v_created_at
      ? {
          id: row.v_id,
          documentId: row.id,
          versionNo: row.v_version_no,
          filename: row.v_filename,
          mime: row.v_mime,
          sizeBytes: row.v_size_bytes,
          status: row.v_status,
          error: row.v_error,
          pageCount: row.v_page_count,
          progressPages: row.v_progress_pages ?? 0,
          totalPages: row.v_total_pages ?? 0,
          summary: row.v_summary ?? null,
          topics: Array.isArray(row.v_topics) ? row.v_topics : [],
          suggestedQuestions: Array.isArray(row.v_suggested_questions)
            ? row.v_suggested_questions
            : [],
          createdAt: row.v_created_at.toISOString()
        }
      : null;

  return {
    id: row.id,
    title: row.title,
    currentVersionId: row.current_version_id,
    latestVersion,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString()
  };
}

export class DocumentRepository {
  public constructor(private readonly db: PostgresPool) {}

  public async listByUser(userId: string): Promise<DocumentDto[]> {
    return this.db.withUser(userId, async (client) => {
      // Single LATERAL join fetches latest version per document with zero N+1 loops.
      const rows = await client.query<IDocumentJoinedRow>(
        `SELECT d.id,
                d.title,
                d.current_version_id,
                d.created_at,
                d.updated_at,
                lv.id AS v_id,
                lv.version_no AS v_version_no,
                lv.filename AS v_filename,
                lv.mime AS v_mime,
                lv.size_bytes AS v_size_bytes,
                lv.status AS v_status,
                lv.error AS v_error,
                lv.page_count AS v_page_count,
                lv.progress_pages AS v_progress_pages,
                lv.total_pages AS v_total_pages,
                lv.summary AS v_summary,
                lv.topics AS v_topics,
                lv.suggested_questions AS v_suggested_questions,
                lv.created_at AS v_created_at
         FROM documents d
         LEFT JOIN LATERAL (
           SELECT id, version_no, filename, mime, size_bytes, status, error, page_count,
                  progress_pages, total_pages, summary, topics, suggested_questions, created_at
           FROM document_versions
           WHERE document_id = d.id AND user_id = $1
           ORDER BY version_no DESC
           LIMIT 1
         ) lv ON TRUE
         WHERE d.user_id = $1
         ORDER BY d.updated_at DESC`,
        [userId]
      );
      return rows.map(mapJoinedDocument);
    });
  }

  public async findDuplicateCurrentBySha256(
    userId: string,
    sha256: string
  ): Promise<DocumentDto | null> {
    return this.db.withUser(userId, async (client) => {
      const rows = await client.query<IDocumentJoinedRow>(
        `SELECT d.id,
                d.title,
                d.current_version_id,
                d.created_at,
                d.updated_at,
                v.id AS v_id,
                v.version_no AS v_version_no,
                v.filename AS v_filename,
                v.mime AS v_mime,
                v.size_bytes AS v_size_bytes,
                v.status AS v_status,
                v.error AS v_error,
                v.page_count AS v_page_count,
                v.progress_pages AS v_progress_pages,
                v.total_pages AS v_total_pages,
                v.summary AS v_summary,
                v.topics AS v_topics,
                v.suggested_questions AS v_suggested_questions,
                v.created_at AS v_created_at
         FROM documents d
         INNER JOIN document_versions v ON v.id = d.current_version_id
         WHERE d.user_id = $1 AND v.sha256 = $2
         LIMIT 1`,
        [userId, sha256]
      );
      const row = rows[0];
      return row ? mapJoinedDocument(row) : null;
    });
  }

  public async listVersions(userId: string, documentId: string): Promise<DocumentVersionDto[]> {
    return this.db.withUser(userId, async (client) => {
      const rows = await client.query<IVersionRow>(
        `SELECT id, document_id, version_no, filename, mime, size_bytes, storage_key, status, error,
                page_count, progress_pages, total_pages, summary, topics, suggested_questions, created_at
         FROM document_versions
         WHERE user_id = $1 AND document_id = $2
         ORDER BY version_no DESC`,
        [userId, documentId]
      );
      return rows.map(mapVersionRow);
    });
  }

  public async searchLibrary(
    userId: string,
    query: string,
    limit = 20
  ): Promise<LibrarySearchHitDto[]> {
    return this.db.withUser(userId, async (client) => {
      interface ISearchRow {
        chunk_id: string;
        document_id: string;
        document_title: string;
        version_no: number;
        page_start: number;
        page_end: number;
        snippet: string;
        rank: number;
      }

      const rows = await client.query<ISearchRow>(
        `SELECT c.id AS chunk_id,
                d.id AS document_id,
                d.title AS document_title,
                dv.version_no,
                c.page_start,
                c.page_end,
                ts_headline(
                  'english',
                  c.content,
                  websearch_to_tsquery('english', $2),
                  'StartSel=**, StopSel=**, MaxWords=35, MinWords=12'
                ) AS snippet,
                ts_rank(c.tsv, websearch_to_tsquery('english', $2))::float8 AS rank
         FROM chunks c
         INNER JOIN documents d ON d.id = c.document_id
         INNER JOIN document_versions dv ON dv.id = c.version_id
         WHERE c.user_id = $1
           AND d.user_id = $1
           AND d.current_version_id = c.version_id
           AND c.tsv @@ websearch_to_tsquery('english', $2)
         ORDER BY rank DESC
         LIMIT $3`,
        [userId, query, limit]
      );

      return rows.map((r) => ({
        chunkId: r.chunk_id,
        documentId: r.document_id,
        documentTitle: r.document_title,
        versionNo: r.version_no,
        pageStart: r.page_start,
        pageEnd: r.page_end,
        snippet: r.snippet,
        rank: Number(r.rank)
      }));
    });
  }

  public async getCurrentVersionFile(
    userId: string,
    documentId: string
  ): Promise<{ filename: string; mime: string; storageKey: string } | null> {
    return this.db.withUser(userId, async (client) => {
      const rows = await client.query<{
        filename: string;
        mime: string;
        storage_key: string | null;
      }>(
        `SELECT v.filename, v.mime, v.storage_key
         FROM documents d
         INNER JOIN document_versions v ON v.id = COALESCE(d.current_version_id, (
           SELECT id FROM document_versions WHERE document_id = d.id ORDER BY version_no DESC LIMIT 1
         ))
         WHERE d.id = $1 AND d.user_id = $2
         LIMIT 1`,
        [documentId, userId]
      );
      const row = rows[0];
      if (!row || !row.storage_key) {
        return null;
      }
      return {
        filename: row.filename,
        mime: row.mime,
        storageKey: row.storage_key
      };
    });
  }

  public async createQueuedUpload(input: {
    userId: string;
    documentId: string | null;
    title: string;
    versionId: string;
    filename: string;
    mime: string;
    sizeBytes: number;
    sha256: string;
    storageKey: string;
  }): Promise<{ documentId: string; versionId: string }> {
    return this.db.withUser(input.userId, async (client) => {
      let targetDocId = input.documentId;
      let nextVersionNo = 1;

      if (targetDocId) {
        const existingDoc = await client.query<{ id: string }>(
          `SELECT id FROM documents WHERE id = $1 AND user_id = $2 LIMIT 1`,
          [targetDocId, input.userId]
        );
        if (existingDoc.length === 0) {
          throw new Error("TARGET_DOCUMENT_NOT_FOUND");
        }

        const versionRows = await client.query<{ max_no: number }>(
          `SELECT COALESCE(MAX(version_no), 0)::int AS max_no
           FROM document_versions
           WHERE document_id = $1 AND user_id = $2`,
          [targetDocId, input.userId]
        );
        nextVersionNo = (versionRows[0]?.max_no ?? 0) + 1;

        await client.query(
          `UPDATE documents SET updated_at = NOW() WHERE id = $1 AND user_id = $2`,
          [targetDocId, input.userId]
        );
      } else {
        const createdDocs = await client.query<{ id: string }>(
          `INSERT INTO documents (user_id, title)
           VALUES ($1, $2)
           RETURNING id`,
          [input.userId, input.title]
        );
        const docId = createdDocs[0]?.id;
        if (!docId) {
          throw new Error("Failed to create document");
        }
        targetDocId = docId;
      }

      await client.query(
        `INSERT INTO document_versions (
           id, document_id, user_id, version_no, filename, mime, size_bytes, sha256, storage_key, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'queued')`,
        [
          input.versionId,
          targetDocId,
          input.userId,
          nextVersionNo,
          input.filename,
          input.mime,
          input.sizeBytes,
          input.sha256,
          input.storageKey
        ]
      );

      await client.query(
        `INSERT INTO ingest_jobs (version_id, user_id)
         VALUES ($1, $2)`,
        [input.versionId, input.userId]
      );

      return { documentId: targetDocId, versionId: input.versionId };
    });
  }

  public async hardDeleteDocumentAndRedactCitations(
    userId: string,
    documentId: string
  ): Promise<{ deleted: boolean; storageKeys: string[] }> {
    return this.db.withUser(userId, async (client) => {
      const storageRows = await client.query<{ storage_key: string }>(
        `SELECT storage_key
         FROM document_versions
         WHERE document_id = $1 AND user_id = $2 AND storage_key IS NOT NULL`,
        [documentId, userId]
      );

      const affectedMessages = await client.query<{ message_id: string }>(
        `SELECT DISTINCT message_id
         FROM citations
         WHERE document_id = $1 AND user_id = $2`,
        [documentId, userId]
      );

      const deletedRows = await client.query<{ id: string }>(
        `DELETE FROM documents
         WHERE id = $1 AND user_id = $2
         RETURNING id`,
        [documentId, userId]
      );

      if (deletedRows.length === 0) {
        return { deleted: false, storageKeys: [] };
      }

      await client.query(
        `UPDATE citations
         SET snippet = NULL
         WHERE document_id = $1 AND user_id = $2`,
        [documentId, userId]
      );

      const messageIds = affectedMessages.map((r) => r.message_id);

      if (messageIds.length > 0) {
        await client.query(
          `UPDATE messages
           SET status = 'redacted',
               content = 'This answer was removed because its source document was deleted.'
           WHERE id = ANY($1::uuid[]) AND user_id = $2`,
          [messageIds, userId]
        );
      }

      return {
        deleted: true,
        storageKeys: storageRows.map((r) => r.storage_key)
      };
    });
  }
}
