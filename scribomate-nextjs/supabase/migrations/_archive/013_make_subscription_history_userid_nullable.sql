-- Migration: 013_make_subscription_history_userid_nullable.sql
-- Purpose: Allow subscription_history to be anonymized (user_id = NULL) when a user deletes their account.
-- Date: 2025-11-21
--
-- This allows the 'deleteAccount' controller to update user_id to NULL, preserving the audit trail
-- while respecting the user's right to be forgotten/anonymized.

ALTER TABLE public.subscription_history
  ALTER COLUMN user_id DROP NOT NULL;

COMMENT ON COLUMN public.subscription_history.user_id IS 'User ID (nullable for anonymized history)';
