-- Fix RLS policies to safely handle empty-string app.user_id via NULLIF
DROP POLICY IF EXISTS sessions_isolation ON sessions;
CREATE POLICY sessions_isolation ON sessions
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

DROP POLICY IF EXISTS documents_isolation ON documents;
CREATE POLICY documents_isolation ON documents
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

DROP POLICY IF EXISTS document_versions_isolation ON document_versions;
CREATE POLICY document_versions_isolation ON document_versions
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

DROP POLICY IF EXISTS chunks_isolation ON chunks;
CREATE POLICY chunks_isolation ON chunks
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

DROP POLICY IF EXISTS ingest_jobs_isolation ON ingest_jobs;
CREATE POLICY ingest_jobs_isolation ON ingest_jobs
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

DROP POLICY IF EXISTS chats_isolation ON chats;
CREATE POLICY chats_isolation ON chats
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

DROP POLICY IF EXISTS messages_isolation ON messages;
CREATE POLICY messages_isolation ON messages
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

DROP POLICY IF EXISTS citations_isolation ON citations;
CREATE POLICY citations_isolation ON citations
  USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);

-- SECURITY DEFINER session lookup by SHA-256 token hash so app_user can authenticate
-- before app.user_id is known, without weakening FORCE ROW LEVEL SECURITY on sessions.
CREATE OR REPLACE FUNCTION lookup_valid_session(p_session_id TEXT)
RETURNS TABLE (
  session_id TEXT,
  user_id UUID,
  email CITEXT,
  user_created_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.id AS session_id,
         u.id AS user_id,
         u.email,
         u.created_at AS user_created_at,
         s.expires_at
  FROM sessions s
  INNER JOIN users u ON u.id = s.user_id
  WHERE s.id = p_session_id AND s.expires_at > NOW()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION revoke_session_by_hash(p_session_id TEXT)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM sessions WHERE id = p_session_id;
$$;

GRANT EXECUTE ON FUNCTION lookup_valid_session(TEXT) TO app_user;
GRANT EXECUTE ON FUNCTION revoke_session_by_hash(TEXT) TO app_user;
