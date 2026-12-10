# ViralLens — Chat With Your Documents

Production-minded RAG web application built with an **npm workspaces** monorepo (`apps/web`, `apps/api`, `packages/shared`), PostgreSQL 16 + `pgvector`, and Docker Compose.

## Monorepo Structure

- `packages/shared` (`@virallens/shared`): Zod schemas and shared TypeScript contracts.
- `apps/api` (`@virallens/api`): Express HTTP server (`src/server.ts`) and ingestion worker (`src/worker.ts`).
- `apps/web` (`@virallens/web`): Next.js App Router + Tailwind CSS frontend.

## Quick Start

```bash
cp .env.example .env
docker compose up --build
```

Services:
- **Web:** http://localhost:3000
- **API Health:** http://localhost:4000/api/health
- **Worker:** background ingestion worker (`apps/api/dist/worker.js`)
- **Postgres:** `pgvector/pgvector:pg16` on port `5432`

## Verification

```bash
npm install
npm run build -w @virallens/shared
npm run typecheck
npm run lint
npm test
```
