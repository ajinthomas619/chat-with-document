-- Migration 004: Document overview, extraction progress, confidence, conflict detection, follow-ups, and feedback

ALTER TABLE document_versions
  ADD COLUMN IF NOT EXISTS summary TEXT NULL,
  ADD COLUMN IF NOT EXISTS topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS suggested_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS progress_pages INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_pages INT NOT NULL DEFAULT 0;

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS confidence_level TEXT NULL CHECK (confidence_level IN ('strong', 'moderate', 'weak')),
  ADD COLUMN IF NOT EXISTS support_summary TEXT NULL,
  ADD COLUMN IF NOT EXISTS has_conflict BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS suggested_followups JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS feedback TEXT NULL CHECK (feedback IN ('up', 'down'));
