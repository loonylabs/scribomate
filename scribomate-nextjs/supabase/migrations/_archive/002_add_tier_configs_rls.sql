-- Migration: Add RLS to tier_configs table
-- Description: tier_configs is a reference table that should be readable by authenticated users

-- Enable RLS on tier_configs (if not already enabled)
ALTER TABLE tier_configs ENABLE ROW LEVEL SECURITY;

-- Policy: Allow all authenticated users to read tier configurations
CREATE POLICY "tier_configs_read_policy"
  ON tier_configs
  FOR SELECT
  TO authenticated
  USING (true);

-- Policy: Only service role can insert/update/delete tier configs
-- (No policy needed - service role bypasses RLS, and we don't want regular users modifying this)
