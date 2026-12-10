# System Architecture — ViralLens (Chat With Your Documents)

## 1. Monorepo Layout (`npm` workspaces)

- `packages/shared` (`@virallens/shared`): Zod validation schemas and shared TypeScript DTOs used by both API and Web.
- `apps/api` (`@virallens/api`): Express HTTP server (`src/server.ts`) and background ingestion worker (`src/worker.ts`) sharing domain services, repositories, and database helpers.
- `apps/web` (`@virallens/web`): Next.js App Router + Tailwind CSS frontend communicating with the API via HTTP/SSE with credentials.

## 2. Runtime Topology (`docker-compose.yml`)

```text
[Next.js Web :3000] ---> [Express API :4000] ---> [PostgreSQL 16 + pgvector :5432]
                                |                              ^
                                v                              |
                       [/data/uploads volume] <--- [Ingestion Worker]
```

- **PostgreSQL 16 + `pgvector`:** Single store for relational metadata, `vector(<EMBEDDING_DIM>)` embeddings (HNSW index), `tsvector` full-text search (GIN index), server-side sessions, and the `ingest_jobs` queue.
- **API (`apps/api/dist/server.js`):** Handles auth, document uploads/downloads/deletes, chat SSE streaming, and citation validation.
- **Worker (`apps/api/dist/worker.js`):** Polls `ingest_jobs` with `SELECT ... FOR UPDATE SKIP LOCKED`, extracts & chunks files, generates embeddings, and performs atomic version swaps.

## 3. Data Isolation & Security Model

Three-layer tenant isolation:
1. **Route authorization:** Every endpoint except `/api/auth/register`, `/api/auth/login`, and `/api/health` requires a valid `httpOnly; Secure; SameSite=Lax` session cookie backed by a SHA-256 hashed session token in Postgres.
2. **Repository scoping:** Every user-owned query filters by `user_id` and returns `404` for resources owned by other users.
3. **PostgreSQL Row-Level Security (RLS):**
   - Migrations run as the table owner; the API and Worker connect as non-owner `app_user`.
   - Every user-owned table has `ENABLE` and `FORCE ROW LEVEL SECURITY` with `USING (user_id = current_setting('app.user_id', true)::uuid)`.
   - All user-data queries execute inside `withUser(userId, fn)`, which runs `SELECT set_config('app.user_id', $1, true)` at the start of the transaction.

## 4. Ingestion & Versioning Pipeline

1. **Upload (API):** Validates MIME type by magic bytes (PDF/DOCX/TXT/MD, max 25 MB), computes SHA-256 to deduplicate identical current versions, writes file to `/data/uploads/<user_id>/<version_id>`, and inserts `document_versions` (`queued`) + `ingest_jobs` in one transaction.
2. **Extraction & Chunking (Worker):**
   - **PDF:** `pdfjs-dist` line reconstruction by `(y, x)` coordinates, heuristic markdown table detection, page-level `pdf-lib` vision fallback when `PDF_VISION_FALLBACK=true`.
   - **DOCX:** `mammoth.convertToHtml` → markdown with section heading locators.
   - **Structure-aware chunker:** Splits on headings/paragraphs (~500–800 tokens, ~15% overlap), never splits inside a table row, and repeats table headers on split table chunks.
3. **Atomic Version Swap:** After batch embedding, a single transaction marks the new version `ready`, sets `documents.current_version_id = new`, marks the previous version `superseded`, deletes old chunks, and schedules old file cleanup.

## 5. Retrieval, Grounded Generation & Deletion

- **Hybrid Search + RRF:** Single SQL query inside `withUser` combines top-30 vector cosine results (`<=>`) and top-30 FTS results (`ts_rank`) restricted to `current_version_id`, merged via Reciprocal Rank Fusion (`k = 60`).
- **Abstain Gate:** Skips LLM generation and returns `abstained` when evidence is absent or below `MIN_SIMILARITY`.
- **Untrusted Document Defense:** Sources are wrapped in `<source>` delimiters, no tools/browsing/code-execution are provided to the LLM, and `react-markdown` disables raw HTML and `img` tags.
- **Post-Validation & Hard Delete:** Server validates `[n]` citation markers after streaming. Deleting a document cascades versions/chunks/jobs, sets `citations.chunk_id = NULL` and `snippet = NULL`, marks citing assistant messages `redacted`, and deletes files from disk.
