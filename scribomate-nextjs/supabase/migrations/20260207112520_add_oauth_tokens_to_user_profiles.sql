-- Migration: Add OAuth tokens storage to user_profiles
-- Provider-agnostic storage for OAuth access/refresh tokens (encrypted)
-- Supports multiple providers (Google, Microsoft, etc.) in single JSONB field

-- Add columns
ALTER TABLE user_profiles
  ADD COLUMN oauth_tokens JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN oauth_tokens_updated_at TIMESTAMPTZ;

-- Add comment
COMMENT ON COLUMN user_profiles.oauth_tokens IS 'Encrypted OAuth tokens per provider. Structure: { "google": { "access_token_encrypted": "...", "refresh_token_encrypted": "...", "expires_at": "ISO8601" } }';
COMMENT ON COLUMN user_profiles.oauth_tokens_updated_at IS 'Timestamp when oauth_tokens was last updated';

-- Index for faster lookups
CREATE INDEX idx_user_profiles_oauth_tokens_updated_at ON user_profiles(oauth_tokens_updated_at) WHERE oauth_tokens IS NOT NULL;
