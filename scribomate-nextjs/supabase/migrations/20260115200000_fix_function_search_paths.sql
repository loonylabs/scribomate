-- ============================================================================
-- Migration: Fix function search_path security issues
-- ============================================================================
-- Priority: HIGH (Security)
-- Issue: Functions without explicit search_path can be exploited via schema injection
-- Reference: Supabase Security Advisor Report 2026-01-15
--
-- Affected functions (6):
--   1. update_updated_at_column - Trigger function used by many tables
--   2. update_cfg_story_spark_tags_updated_at - Trigger for cfg_story_spark
--   3. update_books_last_modified - Trigger for cnt_books
--   4. set_quota_period_end_date - Trigger for bill_quota_balances
--   5. get_book_section_stats - SECURITY DEFINER function for egress optimization
--   6. increment_judy_cache - SECURITY DEFINER function for Judy interactions
--
-- Fix: Add SET search_path = 'public' to all functions
-- ============================================================================

-- -----------------------------------------------------------------------------
-- 1. update_updated_at_column
-- -----------------------------------------------------------------------------
-- Generic trigger function used by multiple tables for updated_at timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. update_cfg_story_spark_tags_updated_at
-- -----------------------------------------------------------------------------
-- Trigger function for cfg_story_spark table
CREATE OR REPLACE FUNCTION public.update_cfg_story_spark_tags_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. update_books_last_modified
-- -----------------------------------------------------------------------------
-- Trigger function for cnt_books to track content changes
CREATE OR REPLACE FUNCTION public.update_books_last_modified()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
BEGIN
  -- Only update last_modified_at if actual content changed
  IF (
    OLD.title IS DISTINCT FROM NEW.title OR
    OLD.book_data IS DISTINCT FROM NEW.book_data OR
    OLD.ui_state IS DISTINCT FROM NEW.ui_state OR
    OLD.world_id IS DISTINCT FROM NEW.world_id
  ) THEN
    NEW.last_modified_at = NOW();
  ELSE
    NEW.last_modified_at = OLD.last_modified_at;
  END IF;

  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. set_quota_period_end_date
-- -----------------------------------------------------------------------------
-- Trigger function for bill_quota_balances to set period end date
CREATE OR REPLACE FUNCTION public.set_quota_period_end_date()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = 'public'
AS $$
BEGIN
  IF NEW.period_end_date IS NULL OR NEW.period_end_date <= NEW.period_start_date THEN
    NEW.period_end_date := NEW.period_start_date + INTERVAL '1 month';
  END IF;
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. get_book_section_stats (SECURITY DEFINER - Critical!)
-- -----------------------------------------------------------------------------
-- Function for egress optimization - returns aggregated section stats
-- SECURITY DEFINER requires search_path to prevent privilege escalation
CREATE OR REPLACE FUNCTION public.get_book_section_stats(p_book_ids uuid[])
RETURNS TABLE (
  book_id uuid,
  section_count int,
  finalized_count int,
  total_word_count bigint,
  sections_status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  RETURN QUERY
  SELECT
    bs.book_id,
    COUNT(*)::int AS section_count,
    COUNT(*) FILTER (WHERE bs.status = 'finalized')::int AS finalized_count,
    COALESCE(SUM(bs.word_count), 0)::bigint AS total_word_count,
    CASE
      WHEN COUNT(*) = 0 THEN 'none'
      WHEN COUNT(*) = COUNT(*) FILTER (WHERE bs.status = 'finalized') THEN 'complete'
      ELSE 'in_progress'
    END AS sections_status
  FROM public.cnt_book_sections bs
  WHERE bs.book_id = ANY(p_book_ids)
  GROUP BY bs.book_id;
END;
$$;

-- -----------------------------------------------------------------------------
-- 6. increment_judy_cache (SECURITY DEFINER - Critical!)
-- -----------------------------------------------------------------------------
-- Function for Judy interaction tracking
-- SECURITY DEFINER requires search_path to prevent privilege escalation
CREATE OR REPLACE FUNCTION public.increment_judy_cache(p_user_id uuid, p_rule_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  INSERT INTO public.user_judy_rules_cache (user_id, rule_id, call_count, last_triggered_at)
  VALUES (p_user_id, p_rule_id, 1, NOW())
  ON CONFLICT (user_id, rule_id)
  DO UPDATE SET
    call_count = public.user_judy_rules_cache.call_count + 1,
    last_triggered_at = NOW();
END;
$$;

-- ============================================================================
-- SUMMARY
-- ============================================================================
-- Fixed 6 functions with SET search_path = 'public':
--   - 4 trigger functions (update_updated_at_column, update_cfg_story_spark_tags_updated_at,
--     update_books_last_modified, set_quota_period_end_date)
--   - 2 SECURITY DEFINER functions (get_book_section_stats, increment_judy_cache)
-- ============================================================================
