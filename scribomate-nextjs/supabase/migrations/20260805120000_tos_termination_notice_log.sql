-- Protocol of the notice that terminates a contract.
--
-- The notice goes out by mail first, the dialogue follows. Each notice keeps a
-- record of six things: when it was sent, to which address, which terms version
-- it concerned, the end date, the paid balance at the time, and whether consent
-- followed.
--
-- Three of the six could not be answered before this migration:
--
--   * the recipient address existed only live in user_profiles.email — change the
--     address and there is no longer any evidence of where notice went;
--   * the terms version was nowhere on the record. At runtime it is
--     CURRENT_TOS_VERSION, but that constant moves, so afterwards nobody can say
--     which version a given notice was about;
--   * the paid balance was computed for the mail and then thrown away. It cannot
--     be recomputed later: the ledger goes with the account.
--
-- The fourth gap is subtler and is the reason this is a table rather than more
-- columns on user_profiles. Accepting the terms clears
-- tos_termination_notified_at and tos_termination_effective_at — correctly, since
-- those two drive the gate and the termination really is void. But that erases
-- the evidence that notice was ever served. A protocol that disappears when the
-- customer agrees is not a protocol. So: one immutable row per notice sent, and
-- consent writes an outcome instead of deleting anything.
--
-- Retention: no separate rule. This is contract evidence for the same event that
-- bill_refund_requests records with reason 'tos_terminated', which keeps 3 years
-- to year end (per the privacy policy) — the same period applies here by analogy; no period
-- was set specifically for this table. Deliberately not enforced by a job: at these
-- volumes a documented rule beats a cron nobody watches, which is the same call
-- taken for the refund requests.

CREATE TABLE IF NOT EXISTS aud_tos_termination_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- SET NULL, not CASCADE: like aud_tos_acceptances and bill_refund_requests the
  -- row outlives the account, because a terminated contract may still be argued
  -- about after the data is gone. email_at_notice keeps it attributable.
  user_id uuid REFERENCES user_profiles(id) ON DELETE SET NULL,

  email_at_notice varchar(255) NOT NULL,
  tos_version varchar(50) NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  effective_at timestamptz NOT NULL,

  -- Balance as it was named in the mail. Zero is a real value here, not a
  -- missing one: the mail promises a refund either way.
  refundable_cents integer NOT NULL DEFAULT 0,
  refundable_currency varchar(3) NOT NULL DEFAULT 'EUR',
  credits_at_notice bigint NOT NULL DEFAULT 0,

  -- A reminder repeats a declaration already made and must never move the date.
  -- Recorded separately so a reminder cannot be mistaken for a second notice.
  is_reminder boolean NOT NULL DEFAULT false,

  outcome varchar(20),
  outcome_at timestamptz,

  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT aud_tos_termination_notices_outcome_valid
    CHECK (outcome IS NULL OR outcome IN ('accepted', 'terminated')),
  -- An outcome without its timestamp says what happened but not when, and a
  -- timestamp without an outcome says the opposite. Neither is evidence.
  CONSTRAINT aud_tos_termination_notices_outcome_paired
    CHECK ((outcome IS NULL) = (outcome_at IS NULL))
);

COMMENT ON TABLE aud_tos_termination_notices IS
  'One immutable row per terms-change notice sent. Records six items: sent_at, email_at_notice, tos_version, effective_at, the paid balance at the time, and the outcome. Survives account deletion with user_id = NULL.';
COMMENT ON COLUMN aud_tos_termination_notices.email_at_notice IS
  'Address the notice actually went to. Snapshot on purpose — user_profiles.email can change, and then there is no evidence of where notice was served.';
COMMENT ON COLUMN aud_tos_termination_notices.tos_version IS
  'The version whose acceptance was outstanding. CURRENT_TOS_VERSION at send time; the constant moves, this does not.';
COMMENT ON COLUMN aud_tos_termination_notices.refundable_cents IS
  'Paid balance as named in the mail. Not recomputable afterwards: the credit ledger is deleted with the account.';
COMMENT ON COLUMN aud_tos_termination_notices.outcome IS
  'NULL = still running. accepted = consent given, the precautionary termination became void. terminated = the deadline passed without consent.';

-- Two questions get asked of this: the history for one person, and which
-- notices are still unresolved.
CREATE INDEX IF NOT EXISTS idx_aud_tos_termination_notices_user
  ON aud_tos_termination_notices (user_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_aud_tos_termination_notices_open
  ON aud_tos_termination_notices (effective_at)
  WHERE outcome IS NULL;

-- No user-facing policy: written and read by admin routes on the service role.
-- The person's own access runs through gdpr_export_user_data below, which is the
-- Art. 15 path and filters by user_id server-side.
ALTER TABLE aud_tos_termination_notices ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Art. 15 export must know about the new table.
--
-- Same lesson as 2026-08-01, when bill_refund_requests was missing here: an
-- incomplete export looks exactly like a complete one. The whole body has to be
-- restated because Postgres cannot amend part of a function.
-- ---------------------------------------------------------------------------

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
    -- Added 2026-08-05 together with the table itself.
    'tos_termination_notices', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM public.aud_tos_termination_notices t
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
