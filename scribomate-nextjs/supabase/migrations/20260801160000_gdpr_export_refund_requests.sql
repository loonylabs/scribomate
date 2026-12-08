-- Include refund requests in the Art. 15 data export.
--
-- The export enumerates every table holding data about a person, one key at a
-- time. bill_refund_requests was added on 2026-07-31 and was missing from it,
-- which would have made any access request quietly incomplete — the worst shape
-- for that failure, since an incomplete export looks exactly like a complete
-- one.
--
-- Nothing else about the function changes; the whole body has to be restated
-- because Postgres has no way to amend part of a function.

CREATE OR REPLACE FUNCTION gdpr_export_user_data(p_user_id uuid)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'export_meta', jsonb_build_object(
      'user_id', p_user_id,
      'generated_at', now(),
      'note', 'Medien-Dateien (PDF/EPUB/Audio/Bilder/Video) liegen im Google Drive des Nutzers, nicht in dieser DB.'
    ),

    -- ---- Profil & Präferenzen ----
    'profile', (SELECT to_jsonb(up) - 'oauth_tokens'
                FROM public.user_profiles up WHERE up.id = p_user_id),
    'preferences', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_preferences t
                             WHERE t.user_id = p_user_id), '[]'::jsonb),

    -- ---- Content (vom Nutzer erstellt) ----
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

    -- ---- Nutzer-State (Verhalten/Fortschritt) ----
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
    'mira_cards', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_mira_cards t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'mira_dust_log', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_mira_dust_log t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'mira_pack_history', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.user_mira_pack_history t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),

    -- ---- Billing / Verträge ----
    'tos_acceptances', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.aud_tos_acceptances t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'credit_purchases', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_credit_purchases t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    -- Added 2026-08-01 together with the table itself.
    'refund_requests', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.bill_refund_requests t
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

    -- ---- Exporte / Jobs ----
    'export_jobs', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.sys_jobs_export t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'llm_jobs', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.sys_jobs_llm t
                       WHERE t.user_id = p_user_id), '[]'::jsonb),
    'pipeline_jobs', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.sys_jobs_pipeline t
                       WHERE t.user_id = p_user_id), '[]'::jsonb)
  );
$$;

COMMENT ON FUNCTION gdpr_export_user_data IS
  'Art. 15 data export. Enumerates every table holding data about the person — a new table must be added here as well, or the export is quietly incomplete.';
