-- Allow worker (running as app_user) to atomically claim the next pending ingest job
-- across all tenants without weakening FORCE ROW LEVEL SECURITY on ingest_jobs.
CREATE OR REPLACE FUNCTION claim_next_ingest_job()
RETURNS TABLE (
  job_id UUID,
  version_id UUID,
  user_id UUID,
  attempts INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job_id UUID;
  v_version_id UUID;
  v_user_id UUID;
  v_attempts INT;
BEGIN
  SELECT ij.id, ij.version_id, ij.user_id, ij.attempts
  INTO v_job_id, v_version_id, v_user_id, v_attempts
  FROM ingest_jobs ij
  WHERE ij.run_after <= NOW()
    AND (ij.locked_at IS NULL OR ij.locked_at < NOW() - INTERVAL '5 minutes')
  ORDER BY ij.run_after ASC
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF v_job_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE ingest_jobs
  SET locked_at = NOW(),
      attempts = ingest_jobs.attempts + 1
  WHERE id = v_job_id;

  job_id := v_job_id;
  version_id := v_version_id;
  user_id := v_user_id;
  attempts := v_attempts + 1;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION list_active_storage_keys()
RETURNS TABLE (storage_key TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT dv.storage_key
  FROM document_versions dv
  WHERE dv.storage_key IS NOT NULL;
$$;

GRANT EXECUTE ON FUNCTION claim_next_ingest_job() TO app_user;
GRANT EXECUTE ON FUNCTION list_active_storage_keys() TO app_user;
