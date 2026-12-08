-- Enable RLS on sys_backup_logs to prevent unrestricted access via anon/authenticated keys.
-- No policies needed: service_role bypasses RLS automatically,
-- all other roles are denied by default (deny-by-default behavior).

ALTER TABLE sys_backup_logs ENABLE ROW LEVEL SECURITY;
