# AGENTS.md — Engineering Spec & Working Rules

You are working on a production-minded "chat with your documents" app built with RAG. Read this whole file before every task. It holds the spec, the architecture, the rules you must follow, and the definition of done. If anything here conflicts with a request, stop and ask. Do not resolve the conflict silently.

## 0. Non-negotiable working rules (anti-hallucination)
- **Never invent APIs.** Confirm every library function, option, or type in `node_modules/<pkg>/package.json` + `.d.ts` or official docs for that exact version.
- **Never invent model names, dimensions or prices.** All model IDs come from env vars (`LLM_MODEL`, `EMBEDDING_MODEL`, `EMBEDDING_DIM`). Never hardcode them in logic.
- **Pin dependency versions** (exact versions in `package.json`, no `^` or `~`). Note any ESM-only package, such as `file-type`, and configure the build for it.
- **Small, verifiable steps.** After each step, run `npm run typecheck && npm run lint && npm test` (using npm workspaces). Paste the real output.
- **No fake completeness.** No TODO stubs, mocked returns, or commented-out logic presented as done. List anything not implemented under "Not done".
- **Strict TypeScript:** Zero `any` and zero `unknown` anywhere in TypeScript code. Follow SOLID principles, strict naming conventions, and zero N+1 queries.
- **Log your mistakes.** Append entries to `docs/AI_NOTES.md`: what was wrong, how it was caught, and the fix.
- **Commits:** One logical change per commit, imperative message (`feat(ingest): ...`, `fix(retrieval): ...`, `test(isolation): ...`). Never commit secrets or `.env`.

## 1. Stack
- Monorepo: **npm workspaces** (`apps/web`, `apps/api`, `packages/shared`)
- `apps/web` — Next.js (App Router) + TypeScript + Tailwind CSS
- `apps/api` — Express + TypeScript (HTTP server and ingestion worker, same codebase, separate entrypoints)
- `packages/shared` — zod schemas and shared types (API contracts)
- Database: PostgreSQL 16 with `pgvector` extension (`pg` / `node-postgres` with hand-written SQL migrations, no ORM)
- Job queue: Postgres `ingest_jobs` table + `SELECT ... FOR UPDATE SKIP LOCKED`
- File storage: local disk volume (`/data/uploads/<user_id>/<version_id>`) behind a `Storage` interface
- Auth: email + password (`argon2id` hash), server-side sessions in Postgres, `httpOnly; Secure; SameSite=Lax` cookie
- Embeddings: provider behind `Embedder` interface (default: OpenAI via `EMBEDDING_MODEL`, `EMBEDDING_DIM`)
- Generation: provider behind `LLM` interface (default: Anthropic Claude via `LLM_MODEL`, streaming)
- Run: `docker compose up --build` starts `postgres`, `api`, `worker`, and `web`.
