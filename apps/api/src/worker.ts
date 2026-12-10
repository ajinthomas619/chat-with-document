import { ENV } from "./config/env.js";
import { PostgresPool } from "./db/pool.js";
import { buildStructureAwareChunks } from "./ingestion/chunker.js";
import { extractDocumentBlocks } from "./ingestion/extractor.js";
import {
  AnthropicLlmProvider,
  DeterministicEmbedder,
  GeminiEmbedder,
  GeminiLlmProvider,
  GroundedFallbackLlmProvider,
  OpenAiEmbedder,
  type IEmbedder,
  type ILlmProvider
} from "./providers/ai.provider.js";
import { LocalDiskStorage } from "./storage/local-disk.storage.js";

const POLL_INTERVAL_MS = ENV.WORKER_POLL_INTERVAL_MS;
const MAX_ATTEMPTS = ENV.WORKER_MAX_ATTEMPTS;
const SWEEP_EVERY_TICKS = ENV.WORKER_SWEEP_EVERY_TICKS;

interface IClaimedJobRow {
  job_id: string;
  version_id: string;
  user_id: string;
  attempts: number;
  document_id: string;
  document_title: string;
  mime: string;
  storage_key: string | null;
}

function createEmbedder(): IEmbedder {
  if (
    (ENV.EMBEDDING_PROVIDER === "gemini" ||
      (ENV.EMBEDDING_PROVIDER === "fallback" && ENV.GEMINI_API_KEY.trim().length > 0 && ENV.OPENAI_API_KEY.trim().length === 0)) &&
    ENV.GEMINI_API_KEY.trim().length > 0
  ) {
    return new GeminiEmbedder(
      ENV.GEMINI_API_KEY,
      ENV.EMBEDDING_MODEL,
      ENV.EMBEDDING_DIM,
      ENV.GEMINI_API_BASE_URL
    );
  }
  if (
    (ENV.EMBEDDING_PROVIDER === "openai" ||
      (ENV.EMBEDDING_PROVIDER === "fallback" && ENV.OPENAI_API_KEY.trim().length > 0)) &&
    ENV.OPENAI_API_KEY.trim().length > 0
  ) {
    return new OpenAiEmbedder(
      ENV.OPENAI_API_KEY,
      ENV.EMBEDDING_MODEL,
      ENV.EMBEDDING_DIM,
      ENV.OPENAI_EMBEDDINGS_URL
    );
  }
  return new DeterministicEmbedder(ENV.EMBEDDING_DIM);
}

function createLlm(): ILlmProvider {
  if (
    (ENV.LLM_PROVIDER === "gemini" ||
      (ENV.LLM_PROVIDER === "fallback" && ENV.GEMINI_API_KEY.trim().length > 0 && ENV.ANTHROPIC_API_KEY.trim().length === 0)) &&
    ENV.GEMINI_API_KEY.trim().length > 0
  ) {
    return new GeminiLlmProvider(
      ENV.GEMINI_API_KEY,
      ENV.LLM_MODEL,
      ENV.GEMINI_API_BASE_URL
    );
  }
  if (
    (ENV.LLM_PROVIDER === "anthropic" ||
      (ENV.LLM_PROVIDER === "fallback" && ENV.ANTHROPIC_API_KEY.trim().length > 0)) &&
    ENV.ANTHROPIC_API_KEY.trim().length > 0
  ) {
    return new AnthropicLlmProvider(
      ENV.ANTHROPIC_API_KEY,
      ENV.LLM_MODEL,
      ENV.ANTHROPIC_MESSAGES_URL,
      ENV.ANTHROPIC_VERSION
    );
  }
  return new GroundedFallbackLlmProvider();
}

const dbPool = new PostgresPool(ENV.DATABASE_URL);
const storage = new LocalDiskStorage(ENV.STORAGE_DIR);
const embedder = createEmbedder();
const llm = createLlm();
let isShuttingDown = false;

async function claimNextJob(): Promise<IClaimedJobRow | null> {
  const claimed = await dbPool.querySystem<{
    job_id: string;
    version_id: string;
    user_id: string;
    attempts: number;
  }>(`SELECT job_id, version_id, user_id, attempts FROM claim_next_ingest_job()`);

  const job = claimed[0];
  if (!job) {
    return null;
  }

  return dbPool.withUser(job.user_id, async (client) => {
    const verRows = await client.query<{
      document_id: string;
      document_title: string;
      mime: string;
      storage_key: string | null;
    }>(
      `SELECT dv.document_id, d.title AS document_title, dv.mime, dv.storage_key
       FROM document_versions dv
       INNER JOIN documents d ON d.id = dv.document_id
       WHERE dv.id = $1 AND dv.user_id = $2
       LIMIT 1`,
      [job.version_id, job.user_id]
    );

    const ver = verRows[0];
    if (!ver) {
      await client.query(`DELETE FROM ingest_jobs WHERE id = $1`, [job.job_id]);
      return null;
    }

    await client.query(
      `UPDATE document_versions SET status = 'processing', error = NULL WHERE id = $1`,
      [job.version_id]
    );

    return {
      job_id: job.job_id,
      version_id: job.version_id,
      user_id: job.user_id,
      attempts: job.attempts,
      document_id: ver.document_id,
      document_title: ver.document_title,
      mime: ver.mime,
      storage_key: ver.storage_key
    };
  });
}

async function processJob(job: IClaimedJobRow): Promise<void> {
  if (!job.storage_key) {
    throw new Error("Missing storage key for document version");
  }

  const t0 = Date.now();
  const buffer = await storage.getStream(job.storage_key);
  const extracted = await extractDocumentBlocks(
    job.mime,
    buffer,
    async (pagesDone, totalPages) => {
      await dbPool.withUser(job.user_id, async (client) => {
        await client.query(
          `UPDATE document_versions
           SET progress_pages = $2, total_pages = $3
           WHERE id = $1`,
          [job.version_id, pagesDone, totalPages]
        );
      });
    }
  );
  const tExtract = Date.now() - t0;
  if (extracted.blocks.length === 0) {
    throw new Error("Document yielded no readable text");
  }

  const chunks = buildStructureAwareChunks(job.document_title, extracted.blocks);
  if (chunks.length === 0) {
    throw new Error("Document produced zero indexable chunks");
  }

  const sampleText = extracted.blocks
    .slice(0, 8)
    .map((b) => b.content)
    .join("\n\n");

  const tEmbedStart = Date.now();
  const [embeddings, overview] = await Promise.all([
    embedder.embedBatch(chunks.map((c) => c.embeddedText)),
    llm.generateDocumentOverview(job.document_title, sampleText)
  ]);
  const tEmbed = Date.now() - tEmbedStart;
  if (embeddings.length !== chunks.length) {
    throw new Error("Embedding count mismatch");
  }

  const tDbStart = Date.now();

  const oldStorageKeysToDelete = await dbPool.withUser(job.user_id, async (client) => {
    const ordinals = chunks.map((c) => c.ordinal);
    const pageStarts = chunks.map((c) => c.pageStart);
    const pageEnds = chunks.map((c) => c.pageEnd);
    const sectionPaths = chunks.map((c) => c.sectionPath);
    const kinds = chunks.map((c) => c.kind);
    const extractions = chunks.map((c) => c.extraction);
    const contents = chunks.map((c) => c.content);
    const tokenCounts = chunks.map((c) => c.tokenCount);
    const vectorStrings = embeddings.map((e) => `[${e.join(",")}]`);
    const userIds = chunks.map(() => job.user_id);
    const docIds = chunks.map(() => job.document_id);
    const verIds = chunks.map(() => job.version_id);

    await client.query(
      `INSERT INTO chunks (
         user_id, document_id, version_id, ordinal, page_start, page_end, section_path, kind, extraction, content, token_count, embedding
       )
       SELECT * FROM UNNEST(
         $1::uuid[],
         $2::uuid[],
         $3::uuid[],
         $4::int[],
         $5::int[],
         $6::int[],
         $7::text[],
         $8::text[],
         $9::text[],
         $10::text[],
         $11::int[],
         $12::vector[]
       )`,
      [
        userIds,
        docIds,
        verIds,
        ordinals,
        pageStarts,
        pageEnds,
        sectionPaths,
        kinds,
        extractions,
        contents,
        tokenCounts,
        vectorStrings
      ]
    );

    const prevVersions = await client.query<{ id: string; storage_key: string | null }>(
      `SELECT id, storage_key
       FROM document_versions
       WHERE document_id = $1 AND user_id = $2 AND id <> $3 AND status = 'ready'`,
      [job.document_id, job.user_id, job.version_id]
    );

    const prevIds = prevVersions.map((v) => v.id);
    if (prevIds.length > 0) {
      await client.query(
        `DELETE FROM chunks WHERE version_id = ANY($1::uuid[]) AND user_id = $2`,
        [prevIds, job.user_id]
      );
      await client.query(
        `UPDATE document_versions
         SET status = 'superseded', storage_key = NULL
         WHERE id = ANY($1::uuid[]) AND user_id = $2`,
        [prevIds, job.user_id]
      );
    }

    await client.query(
      `UPDATE document_versions
       SET status = 'ready',
           page_count = $2,
           progress_pages = $2,
           total_pages = $2,
           summary = $3,
           topics = $4::jsonb,
           suggested_questions = $5::jsonb,
           error = NULL
       WHERE id = $1`,
      [
        job.version_id,
        extracted.pageCount,
        overview.summary,
        JSON.stringify(overview.topics),
        JSON.stringify(overview.suggestedQuestions)
      ]
    );

    await client.query(
      `UPDATE documents
       SET current_version_id = $2, updated_at = NOW()
       WHERE id = $1 AND user_id = $3`,
      [job.document_id, job.version_id, job.user_id]
    );

    await client.query(`DELETE FROM ingest_jobs WHERE id = $1`, [job.job_id]);

    return prevVersions
      .map((v) => v.storage_key)
      .filter((key): key is string => key !== null);
  });

  for (const oldKey of oldStorageKeysToDelete) {
    await storage.remove(oldKey);
  }

  const tDb = Date.now() - tDbStart;
  console.log(
    `[worker] Indexed version=${job.version_id} chunks=${chunks.length} extract=${tExtract}ms embed=${tEmbed}ms db=${tDb}ms`
  );
}

async function markJobFailure(job: IClaimedJobRow, message: string): Promise<void> {
  await dbPool.withUser(job.user_id, async (client) => {
    if (job.attempts >= MAX_ATTEMPTS) {
      await client.query(
        `UPDATE document_versions SET status = 'failed', error = $2 WHERE id = $1`,
        [job.version_id, message]
      );
      await client.query(`DELETE FROM ingest_jobs WHERE id = $1`, [job.job_id]);
    } else {
      const backoffSeconds = Math.pow(2, job.attempts) * 5;
      await client.query(
        `UPDATE ingest_jobs
         SET locked_at = NULL,
             last_error = $2,
             run_after = NOW() + ($3 || ' seconds')::interval
         WHERE id = $1`,
        [job.job_id, message, String(backoffSeconds)]
      );
    }
  });
}

async function sweepOrphanFiles(): Promise<void> {
  const diskKeys = await storage.listAllKeys();
  if (diskKeys.length === 0) {
    return;
  }
  const dbRows = await dbPool.querySystem<{ storage_key: string }>(
    `SELECT storage_key FROM list_active_storage_keys()`
  );
  const activeSet = new Set(dbRows.map((r) => r.storage_key));
  for (const key of diskKeys) {
    if (!activeSet.has(key)) {
      await storage.remove(key);
    }
  }
}

async function runWorkerLoop(): Promise<void> {
  console.log(`[worker] Started ingestion worker (env=${ENV.NODE_ENV})`);
  let tick = 0;

  while (!isShuttingDown) {
    try {
      const job = await claimNextJob();
      if (job) {
        try {
          await processJob(job);
          console.log(`[worker] Indexed version ${job.version_id}`);
        } catch (error) {
          const msg = error instanceof Error ? error.message : "Ingestion failed";
          console.error(`[worker] Job ${job.job_id} failed:`, msg);
          await markJobFailure(job, msg);
        }
        continue;
      }

      tick += 1;
      if (tick % SWEEP_EVERY_TICKS === 0) {
        await sweepOrphanFiles();
      }
    } catch (error) {
      console.error("[worker] Loop error:", error instanceof Error ? error.message : "Unknown");
    }

    await new Promise<void>((resolve) => {
      setTimeout(resolve, POLL_INTERVAL_MS);
    });
  }
}

async function shutdown(signal: string): Promise<void> {
  console.log(`[worker] Received ${signal}, shutting down...`);
  isShuttingDown = true;
  await dbPool.close();
  process.exit(0);
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

void runWorkerLoop();
