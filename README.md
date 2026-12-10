# ViralLens — Chat With Your Documents

> **Quick Start (Run Everything in One Command):** Copy `.env.example` to `.env`, add your AI API key (such as a free Google Gemini key), and run **`docker compose up --build`** (or **`sudo docker compose up --build`** on Linux without Docker group permissions) to start PostgreSQL (`pgvector`), the Express API, the background ingestion worker, and the Next.js frontend at **http://localhost:3000**.

```bash
git clone <your-repo-url>
cd chatt-with-document
cp .env.example .env
# Edit .env to set your AI provider key (see Environment Variables below)
docker compose up --build
```

---

## 1. Running via Docker on Another System

### Prerequisites
- **Docker Engine** (`24+`) and **Docker Compose v2** (`docker compose version`)
  - **macOS / Windows:** Install [Docker Desktop](https://www.docker.com/products/docker-desktop/).
  - **Linux:** Install Docker Engine + Compose plugin. If you see `permission denied while trying to connect to the docker API at unix:///var/run/docker.sock`, either prefix commands with `sudo` or add your user to the `docker` group:
    ```bash
    sudo usermod -aG docker $USER
    newgrp docker
    ```
- **Available Ports:** `3000` (Web UI), `4000` (Express API), and `5432` (PostgreSQL).

### Step-by-Step Setup
1. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   ```
2. **Configure an AI Provider in `.env`:**
   - **Option A — Google Gemini (Free-tier compatible):**
     ```env
     EMBEDDING_PROVIDER=gemini
     LLM_PROVIDER=gemini
     GEMINI_API_KEY=your_google_ai_studio_key
     EMBEDDING_MODEL=gemini-embedding-001
     EMBEDDING_DIM=1536
     LLM_MODEL=gemini-2.5-flash
     ```
   - **Option B — OpenAI Embeddings + Anthropic Claude:**
     ```env
     EMBEDDING_PROVIDER=openai
     LLM_PROVIDER=anthropic
     OPENAI_API_KEY=sk-...
     EMBEDDING_MODEL=text-embedding-3-small
     EMBEDDING_DIM=1536
     ANTHROPIC_API_KEY=sk-ant-...
     LLM_MODEL=claude-3-5-sonnet-latest
     ```
   - **Option C — Offline / No API Key (`fallback` mode):**
     Leave `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, and `GEMINI_API_KEY` empty and set `MIN_SIMILARITY=0.05` for local deterministic hash testing.

3. **Build and Start All Services:**
   ```bash
   docker compose up --build
   ```
   Run in detached mode with `-d`:
   ```bash
   docker compose up -d --build
   ```

4. **Verify Services Are Healthy:**
   - **Web App:** http://localhost:3000
   - **API Health:** http://localhost:4000/api/health (`{"status":"ok","database":"connected"}`)
   - **Logs:** `docker compose logs -f api worker web`

5. **Stopping & Resetting:**
   ```bash
   # Stop containers (preserves Postgres data and uploaded files)
   docker compose down

   # Stop containers AND wipe database + uploaded files volumes
   docker compose down -v
   ```

---

## 2. Environment Variables Reference (`.env`)

All configuration is driven via environment variables (no hardcoded model IDs, dimensions, limits, or secrets in code).

### PostgreSQL & Migrations
| Variable | Default | Description |
| :--- | :--- | :--- |
| `POSTGRES_USER` | `virallens` | Postgres superuser/owner used by migrations. |
| `POSTGRES_PASSWORD` | `virallens_dev_password` | Postgres owner password (change in production). |
| `POSTGRES_DB` | `virallens_docs` | Database name. |
| `POSTGRES_PORT` | `5432` | Host port mapped to Postgres. |
| `DATABASE_URL` | `postgresql://app_user:app_user_dev_password@postgres:5432/virallens_docs` | Non-owner `app_user` connection used by `api` and `worker` so PostgreSQL `FORCE ROW LEVEL SECURITY` is enforced. |
| `MIGRATION_DATABASE_URL` | `postgresql://virallens:virallens_dev_password@postgres:5432/virallens_docs` | Owner connection used by `api` on startup to apply SQL migrations in `apps/api/migrations/`. |

### API, Auth & Worker
| Variable | Default | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Runtime mode (`development`, `test`, `production`). |
| `API_PORT` | `4000` | Express API port. |
| `CORS_ORIGIN` | `http://localhost:3000` | Comma-separated allowed browser origins (automatically allows `localhost`, `127.0.0.1`, and `0.0.0.0` on port `3000` when `http://localhost:3000` is set). |
| `STORAGE_DIR` | `/data/uploads` | Disk volume path where uploaded files are stored under `<user_id>/<version_id>`. |
| `SESSION_COOKIE_NAME` | `vl_session` | Name of the `httpOnly; SameSite=Lax` session cookie. |
| `SESSION_TTL_HOURS` | `168` | Sliding session lifetime in hours (renewed automatically when <50% remains). |
| `MAX_UPLOAD_BYTES` | `26214400` | Maximum allowed upload size in bytes (`25 MB`). |
| `AUTH_RATE_LIMIT_WINDOW_MS` | `900000` | Auth rate-limit window in ms (`15 min`). |
| `AUTH_RATE_LIMIT_MAX` | `60` | Max auth requests per window per IP. |
| `CHAT_RATE_LIMIT_WINDOW_MS` | `60000` | Chat streaming rate-limit window in ms (`1 min`). |
| `CHAT_RATE_LIMIT_MAX` | `30` | Max chat requests per window. |
| `WORKER_POLL_INTERVAL_MS` | `1000` | Worker queue polling interval in ms. |
| `WORKER_MAX_ATTEMPTS` | `3` | Max retry attempts per failed ingestion job. |
| `WORKER_SWEEP_EVERY_TICKS` | `24` | Idle ticks between orphan-file sweeps on disk. |

### RAG, Retrieval & AI Providers
| Variable | Default | Description |
| :--- | :--- | :--- |
| `MIN_SIMILARITY` | `0.35` | Minimum cosine similarity threshold before abstaining (when no keyword hit exists). |
| `RAG_TOP_K` | `8` | Number of RRF-merged chunks passed to the LLM. |
| `RAG_RRF_K` | `60` | Reciprocal Rank Fusion constant (`k`). |
| `DEFAULT_CHAT_TITLE` | `New Conversation` | Default title for new chats. |
| `EMBEDDING_PROVIDER` | `fallback` | `gemini`, `openai`, or `fallback` (auto-detects key or uses local deterministic embedder). |
| `LLM_PROVIDER` | `fallback` | `gemini`, `anthropic`, or `fallback` (auto-detects key or uses grounded snippet fallback). |
| `GEMINI_API_KEY` | *(empty)* | Google AI Studio API key (free-tier compatible). |
| `GEMINI_API_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` | Gemini REST API base URL. |
| `OPENAI_API_KEY` | *(empty)* | OpenAI API key for embeddings. |
| `OPENAI_EMBEDDINGS_URL` | `https://api.openai.com/v1/embeddings` | OpenAI embeddings endpoint. |
| `ANTHROPIC_API_KEY` | *(empty)* | Anthropic API key for Claude generation. |
| `ANTHROPIC_MESSAGES_URL` | `https://api.anthropic.com/v1/messages` | Anthropic messages endpoint. |
| `ANTHROPIC_VERSION` | `2023-06-01` | Anthropic API version header. |
| `EMBEDDING_MODEL` | `text-embedding-3-small` | Embedding model ID (e.g. `gemini-embedding-001` or `text-embedding-3-small`). |
| `EMBEDDING_DIM` | `1536` | Embedding vector dimension (must match `vector(1536)` in SQL schema). |
| `LLM_MODEL` | `claude-3-5-sonnet-latest` | Chat model ID (e.g. `gemini-2.5-flash` or `claude-3-5-sonnet-latest`). |

### Web Frontend (`apps/web`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `WEB_PORT` | `3000` | Host port mapped to Next.js. |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000/api` | Public API URL baked into the Next.js client bundle at Docker build time. |
| `NEXT_PUBLIC_POLL_INTERVAL_MS` | `1000` | Base interval for exponential-backoff document status polling. |
| `NEXT_PUBLIC_MAX_UPLOAD_BYTES` | `26214400` | Client-side pre-upload size limit (`25 MB`). |

---

## 3. Architecture & Key Features

- **Monorepo (`npm` workspaces):** `packages/shared` (`@virallens/shared` Zod contracts), `apps/api` (`server.ts` + `worker.ts`), `apps/web` (Next.js App Router + Tailwind CSS).
- **Three-Layer Tenant Isolation:** Route auth (`argon2id` + Postgres SHA-256 `sessions` + sliding `httpOnly` cookie), `user_id`-scoped queries, and PostgreSQL `FORCE ROW LEVEL SECURITY` via `withUser(userId, fn)`.
- **Layout-Aware Ingestion & Versioning:** Magic-byte validation (`file-type`), SHA-256 deduplication, `pdfjs-dist` line/table reconstruction with live page progress, `mammoth` DOCX→Markdown, structure-aware chunking with repeating table headers, auto-generated `"What's in this doc?"` overview, and atomic version swaps.
- **Grounded Hybrid RAG:** Vector cosine + `tsvector` FTS merged via RRF (`k=60`), abstain gate (`NOT_FOUND`), confidence indicators, conflict detection badges, clickable `[n]` source/PDF page inspector, Markdown/PDF chat export, library keyword search, and hard deletion with snippet redaction.

---

## 4. Local Development & Verification (Without Docker)

```bash
npm install
npm run build -w @virallens/shared
npm run typecheck
npm run lint
npm test
```
