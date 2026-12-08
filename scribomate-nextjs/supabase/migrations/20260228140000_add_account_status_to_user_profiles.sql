-- Add account_status to user_profiles for beta whitelist feature
-- New users default to 'pending', admins manually approve to 'approved'

ALTER TABLE user_profiles
ADD COLUMN account_status TEXT NOT NULL DEFAULT 'pending'
CONSTRAINT chk_account_status CHECK (account_status IN ('pending', 'approved'));

-- Partial index for admin queries (find pending users quickly)
CREATE INDEX idx_user_profiles_account_status_pending
ON user_profiles (account_status)
WHERE account_status = 'pending';

-- Auto-approve all existing users (they registered before beta gate)
UPDATE user_profiles SET account_status = 'approved';

-- Comment for documentation
COMMENT ON COLUMN user_profiles.account_status IS 'Beta access status: pending (waitlist) or approved (full access). Managed by admins.';
