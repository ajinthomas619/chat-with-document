# AI Notes & Mistake Log

This file records mistakes made by the AI during development, how they were caught, and the fix applied.

<!-- Append entries below as mistakes are caught during build & verification -->

## 2026-12-10 — RLS `current_setting('app.user_id', true)::uuid` & `sessions` Lookup Crash
- **What was wrong:** `001_init.sql` defined RLS policies with `current_setting('app.user_id', true)::uuid`, and `AuthRepository.findValidSession` queried `sessions` directly via `querySystem` (without `app.user_id` set). When `DATABASE_URL` connected as non-owner `app_user` with `FORCE ROW LEVEL SECURITY`, `current_setting('app.user_id', true)` returned `''` (empty string) after transaction-local `set_config` calls, causing `''::uuid` to fail with `invalid input syntax for type uuid: ""` (`500` on `/api/auth/me` and `401` on subsequent routes).
- **How it was caught:** Reproducing the register -> `/api/auth/me` -> `/api/documents` -> `/api/chats` flow with `curl -b` against the running API container returned `201` on register followed by `500` on `/api/auth/me`.
- **Fix:** Added `002_fix_rls_and_session_lookup.sql` wrapping `current_setting('app.user_id', true)` in `NULLIF(..., '')::uuid`, created `SECURITY DEFINER` functions `lookup_valid_session(TEXT)` and `revoke_session_by_hash(TEXT)` granted to `app_user`, updated `AuthRepository` to call them, and ran migrations automatically on API startup (`apps/api/src/server.ts` + `apps/api/Dockerfile`).
