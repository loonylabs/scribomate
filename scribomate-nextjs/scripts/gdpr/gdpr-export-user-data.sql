-- =============================================================================
-- GDPR right of access / data portability (Art. 15 & 20 GDPR) — per-user data export
-- =============================================================================
--
-- Purpose: in response to a data subject request, output all personal data of a
-- user as machine-readable JSON (Art. 20: "structured, commonly used and
-- machine-readable"). Covers the content of Art. 15 (access); the meta information
-- that Art. 15 ADDITIONALLY REQUIRES (purposes, recipients, retention period,
-- rights) belongs in the operator's own cover letter — not in this SQL.
--
-- Source of the table list: information_schema (all public tables with
-- user_id) + the deletion logic in src/lib/services/entityCascade.service.ts
-- (the same tables that are removed on account deletion = the tables
-- that belong to a user). As of: 2026-06-01.
--
-- MAINTENANCE: on schema changes (new user_id table) add it here.
-- Drift check (shows user_id tables that may still be missing):
--   SELECT table_name FROM information_schema.columns
--   WHERE table_schema='public' AND column_name='user_id' ORDER BY 1;
--
-- EXECUTION: in the Supabase SQL editor (runs as 'postgres' → bypasses RLS) or
-- via service role / psql as superuser. NOT as anon/authenticated.
--
-- SECURITY: oauth_tokens are deliberately removed from the profile export
-- (access credentials, not subject to the right of access). Media files (PDF/audio/
-- images/video) are NOT in the DB but in the user's Google Drive
-- (bring-your-own-storage); the user already has direct access to them.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.gdpr_export_user_data(p_user_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
AS $$
  SELECT jsonb_build_object(
    'export_meta', jsonb_build_object(
      'user_id', p_user_id,
      'generated_at', now(),
      'note', 'Medien-Dateien (PDF/EPUB/Audio/Bilder/Video) liegen im Google Drive des Nutzers, nicht in dieser DB.'
    ),

    -- ---- Profile & preferences ----
    'profile', (SELECT to_jsonb(up) - 'oauth_tokens'
                FROM public.user_profiles up WHERE up.id = p_user_id),
    'preferences', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_preferences t
                             WHERE t.user_id = p_user_id), '[]'::jsonb),

    -- ---- Content (created by the user) ----
    'books', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_books t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'book_sections', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_book_sections t
                       WHERE t.book_id IN (SELECT id FROM public.cnt_books WHERE user_id = p_user_id)), '[]'::jsonb),
    'book_entities', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_book_entities t
                       WHERE t.book_id IN (SELECT id FROM public.cnt_books WHERE user_id = p_user_id)), '[]'::jsonb),
    'worlds', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_worlds t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'entities', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_entities t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'series', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_series t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'series_episodes', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_series_episodes t
                       WHERE t.series_id IN (SELECT id FROM public.cnt_series WHERE user_id = p_user_id)
                          OR t.book_id   IN (SELECT id FROM public.cnt_books  WHERE user_id = p_user_id)), '[]'::jsonb),
    'collections', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_collections t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'collection_items', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_collection_items t
                       WHERE t.book_id IN (SELECT id FROM public.cnt_books WHERE user_id = p_user_id)), '[]'::jsonb),
    'adventures', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.cnt_adventures t
                       WHERE t.book_id IN (SELECT id FROM public.cnt_books WHERE user_id = p_user_id)), '[]'::jsonb),

    -- ---- User state (behaviour/progress) ----
    'adventure_sessions', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_adventure_sessions t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'book_positions', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_book_positions t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'whiteboard_sessions', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.sess_whiteboard t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'ai_assistant_sessions', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.sess_ai_assistant t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'judy_interactions', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_judy_interactions t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'judy_rules_cache', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_judy_rules_cache t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),

    -- ---- Mira Cards ----
    'mira_cards', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_mira_cards t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'mira_dust_log', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_mira_dust_log t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'mira_pack_history', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_mira_pack_history t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),

    -- ---- Billing / contracts ----
    'tos_acceptances', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.aud_tos_acceptances t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'credit_purchases', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_credit_purchases t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'credit_ledger', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_credit_ledger t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'quota_balances', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_quota_balances t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'usage_logs', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_usage_logs t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'coupon_usages', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_coupon_usages t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'coupon_codes_owned', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_coupon_codes t
                       WHERE t.owner_user_id = p_user_id), '[]'::jsonb),
    'referral_rewards', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_referral_rewards t
                       WHERE t.referrer_user_id = p_user_id), '[]'::jsonb),
    'partner_account', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_partner_accounts t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),

    -- ---- Job tracking (contains the user's prompts + AI outputs) ----
    'export_jobs', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.sys_jobs_export t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'llm_jobs', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.sys_jobs_llm t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'pipeline_jobs', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.sys_jobs_pipeline t
                       WHERE t.user_id = p_user_id), '[]'::jsonb)
  );
$$;

-- =============================================================================
-- USAGE
-- =============================================================================
--
-- 1) Resolve the user_id from the e-mail address of the (verified) request:
--      SELECT id, email FROM public.user_profiles WHERE lower(email) = lower('request@example.com');
--
-- 2) Generate the export (the result is ONE jsonb value):
--      SELECT public.gdpr_export_user_data('<UUID-FROM-STEP-1>');
--
-- 3) Save as a file (psql, pretty-printed):
--      \pset format unaligned
--      \pset tuples_only on
--      \o gdpr_export_<uuid>.json
--      SELECT jsonb_pretty(public.gdpr_export_user_data('<UUID>'));
--      \o
--
--    (Supabase SQL editor: export / copy the result as JSON.)
-- =============================================================================
