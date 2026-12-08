-- Backup logging table for automated database backups
-- Tracks each backup attempt with status, storage target, and metadata

CREATE TABLE sys_backup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failure')),
  storage_target TEXT NOT NULL CHECK (storage_target IN ('railway', 'supabase', 'both')),
  file_name TEXT,
  file_size_bytes BIGINT,
  duration_seconds NUMERIC(10, 2),
  error_message TEXT,
  metadata JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for monitoring queries (recent backups by status)
CREATE INDEX idx_sys_backup_logs_status_created
  ON sys_backup_logs(status, created_at DESC);

-- No RLS needed - system table accessed only via service role key
