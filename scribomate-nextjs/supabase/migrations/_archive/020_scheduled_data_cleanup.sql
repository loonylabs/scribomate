-- ============================================
-- Migration 020: Scheduled Data Cleanup
-- GDPR Art. 5 Compliance - Automatic Deletion
-- ============================================

-- 1. Enable pg_cron extension
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- 2. Audit-Log Table for deletion tracking (Art. 5 Abs. 2 DSGVO - Rechenschaftspflicht)
CREATE TABLE IF NOT EXISTS data_deletion_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name VARCHAR(100) NOT NULL,
  deletion_type VARCHAR(50) NOT NULL, -- 'automatic', 'user_initiated', 'admin'
  records_affected INT NOT NULL,
  deletion_reason VARCHAR(255),
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata JSONB
);

CREATE INDEX IF NOT EXISTS idx_deletion_log_table ON data_deletion_log(table_name);
CREATE INDEX IF NOT EXISTS idx_deletion_log_executed_at ON data_deletion_log(executed_at);

-- 3. Add ip_address column to credit_purchases (missing in original schema)
ALTER TABLE credit_purchases
  ADD COLUMN IF NOT EXISTS ip_address INET;

COMMENT ON COLUMN credit_purchases.ip_address IS
  'IP address at purchase time. Retained 6 months or until ip_retention_extended (Art. 6 Abs. 4 DSGVO).';

-- 4. Add ip_retention_extended flag for legal disputes
ALTER TABLE credit_purchases
  ADD COLUMN IF NOT EXISTS ip_retention_extended BOOLEAN DEFAULT FALSE;

COMMENT ON COLUMN credit_purchases.ip_retention_extended IS
  'Set to TRUE if IP must be retained longer due to legal dispute (Art. 17 Abs. 3 lit. e DSGVO)';

-- 5. Add ip_deleted_at tracking columns
ALTER TABLE tos_acceptances
  ADD COLUMN IF NOT EXISTS ip_deleted_at TIMESTAMPTZ;

ALTER TABLE credit_purchases
  ADD COLUMN IF NOT EXISTS ip_deleted_at TIMESTAMPTZ;

-- ============================================
-- DELETION FUNCTIONS WITH AUDIT LOGGING
-- ============================================


-- 5b. Delete old usage logs (6 months)
CREATE OR REPLACE FUNCTION cleanup_old_usage_logs()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_deleted_count INT;
BEGIN
  WITH deleted AS (
    DELETE FROM usage_logs
    WHERE created_at < NOW() - INTERVAL '6 months'
    RETURNING *
  )
  SELECT COUNT(*) INTO v_deleted_count FROM deleted;

  IF v_deleted_count > 0 THEN
    INSERT INTO data_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('usage_logs', 'automatic', v_deleted_count, 'Retention policy: 6 months (Art. 6 Abs. 1 lit. f DSGVO)');
  END IF;
END;
$$;

-- 5c. Delete old IP addresses from tos_acceptances (6 months)
CREATE OR REPLACE FUNCTION cleanup_tos_ip_addresses()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_updated_count INT;
BEGIN
  WITH updated AS (
    UPDATE tos_acceptances
    SET ip_address = NULL, ip_deleted_at = NOW()
    WHERE accepted_at < NOW() - INTERVAL '6 months'
      AND ip_address IS NOT NULL
    RETURNING *
  )
  SELECT COUNT(*) INTO v_updated_count FROM updated;

  IF v_updated_count > 0 THEN
    INSERT INTO data_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('tos_acceptances', 'automatic', v_updated_count, 'IP retention policy: 6 months (Art. 6 Abs. 4 DSGVO)');
  END IF;
END;
$$;

-- 5d. Delete old IP addresses from credit_purchases (6 months, unless extended)
CREATE OR REPLACE FUNCTION cleanup_purchase_ip_addresses()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_updated_count INT;
BEGIN
  WITH updated AS (
    UPDATE credit_purchases
    SET ip_address = NULL, ip_deleted_at = NOW()
    WHERE created_at < NOW() - INTERVAL '6 months'
      AND ip_address IS NOT NULL
      AND ip_retention_extended = FALSE
    RETURNING *
  )
  SELECT COUNT(*) INTO v_updated_count FROM updated;

  IF v_updated_count > 0 THEN
    INSERT INTO data_deletion_log (table_name, deletion_type, records_affected, deletion_reason)
    VALUES ('credit_purchases', 'automatic', v_updated_count, 'IP retention policy: 6 months (Art. 6 Abs. 4 DSGVO)');
  END IF;
END;
$$;

-- 5e. Cleanup old audit logs (3 years - no personal data)
CREATE OR REPLACE FUNCTION cleanup_old_deletion_logs()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM data_deletion_log
  WHERE executed_at < NOW() - INTERVAL '3 years';
END;
$$;

-- ============================================
-- SCHEDULE CRON JOBS
-- ============================================

-- Unschedule existing jobs if they exist (idempotent)
SELECT cron.unschedule('cleanup_usage_logs') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup_usage_logs');
SELECT cron.unschedule('cleanup_tos_ip') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup_tos_ip');
SELECT cron.unschedule('cleanup_purchase_ip') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup_purchase_ip');
SELECT cron.unschedule('cleanup_audit_logs') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cleanup_audit_logs');

-- Usage Logs: Daily at 2:00 AM
SELECT cron.schedule(
  'cleanup_usage_logs',
  '0 2 * * *',
  'SELECT cleanup_old_usage_logs()'
);

-- ToS IP Addresses: Daily at 3:00 AM
SELECT cron.schedule(
  'cleanup_tos_ip',
  '0 3 * * *',
  'SELECT cleanup_tos_ip_addresses()'
);

-- Purchase IP Addresses: Daily at 4:00 AM
SELECT cron.schedule(
  'cleanup_purchase_ip',
  '0 4 * * *',
  'SELECT cleanup_purchase_ip_addresses()'
);

-- Audit Logs: Monthly on 1st at 5:00 AM
SELECT cron.schedule(
  'cleanup_audit_logs',
  '0 5 1 * *',
  'SELECT cleanup_old_deletion_logs()'
);

-- ============================================
-- RLS POLICIES
-- ============================================

-- Enable RLS on audit log table
ALTER TABLE data_deletion_log ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "deletion_log_select_policy" ON data_deletion_log;
DROP POLICY IF EXISTS "deletion_log_insert_policy" ON data_deletion_log;

-- Authenticated users can view deletion audit log (no personal data)
CREATE POLICY "deletion_log_select_policy"
  ON data_deletion_log FOR SELECT
  TO authenticated
  USING (true);

-- Only service role can insert (via cleanup functions)
CREATE POLICY "deletion_log_insert_policy"
  ON data_deletion_log FOR INSERT
  TO service_role
  WITH CHECK (true);

-- ============================================
-- GRANTS
-- ============================================

GRANT SELECT ON data_deletion_log TO authenticated;
GRANT EXECUTE ON FUNCTION cleanup_old_usage_logs() TO service_role;
GRANT EXECUTE ON FUNCTION cleanup_tos_ip_addresses() TO service_role;
GRANT EXECUTE ON FUNCTION cleanup_purchase_ip_addresses() TO service_role;
GRANT EXECUTE ON FUNCTION cleanup_old_deletion_logs() TO service_role;

-- ============================================
-- UPDATE COMMENTS (Correct retention period)
-- ============================================

COMMENT ON TABLE tos_acceptances IS
  'AGB acceptances - retained 8 years per § 147 AO (as of 2025). IP deleted after 6 months.';

COMMENT ON TABLE credit_purchases IS
  'Credit purchases - retained 8 years per § 147 AO (as of 2025). IP deleted after 6 months unless dispute.';
