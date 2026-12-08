-- Create private storage bucket for encrypted backup redundancy
INSERT INTO storage.buckets (id, name, public)
VALUES ('system-backups', 'system-backups', false);

-- No RLS policies needed - accessed only via service role key
