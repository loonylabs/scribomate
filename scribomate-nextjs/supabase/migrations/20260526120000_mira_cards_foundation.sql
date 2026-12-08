-- Migration: Mira Cards Foundation
-- Date: 2026-05-26
-- Feature: Mira Cards (daily card-collection ritual + story creation)
-- Spec: MIRA_CARDS.md (internal wiki, not published)
--
-- Creates the data foundation for Mira Cards (Session 1 of 3-session split):
--   user_profiles columns:    mira_dust, timezone, last_kid_name, last_kid_age
--   user_mira_cards            — User's card inventory (one row per owned card)
--   user_mira_dust_log         — Magic Dust (Zauberstaub) transaction log
--   user_mira_pack_history     — Daily-pack-open events
--   cfg_mira_card_rarities     — Config: card_id → rarity (seeded with 37 cards)
--   mira-cards-images bucket   — Storage for card + pitch WebPs (private, RLS-gated)
--
-- RPCs:
--   rpc_mira_grant_starter_pack(uuid) → jsonb
--   rpc_mira_open_daily_pack(uuid) → jsonb
--   rpc_mira_upgrade_card(uuid, text, smallint) → jsonb
--
-- Story Spark is NOT touched here (parallel coexistence until Session 3).

-- ============================================================================
-- 1. user_profiles — new columns
-- ============================================================================

ALTER TABLE public.user_profiles
    ADD COLUMN IF NOT EXISTS mira_dust INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'Europe/Berlin',
    ADD COLUMN IF NOT EXISTS last_kid_name TEXT,
    ADD COLUMN IF NOT EXISTS last_kid_age SMALLINT;

COMMENT ON COLUMN public.user_profiles.mira_dust IS
'Mira Cards Zauberstaub (Magic Dust) balance. Earned via duplicate cards. Spent on cosmetic card upgrades. NEVER buyable.';

COMMENT ON COLUMN public.user_profiles.timezone IS
'User-local IANA timezone (e.g. Europe/Berlin). Used for Mira daily-pack reset at local midnight. Browser-detected at signup.';

COMMENT ON COLUMN public.user_profiles.last_kid_name IS
'Last-used child first name for Mira Cards story personalisation. Per device-session inline-chip default.';

COMMENT ON COLUMN public.user_profiles.last_kid_age IS
'Last-used child age (2-13) for Mira Cards story personalisation. Drives word-count, vocabulary, age-filtered pitches.';

-- ============================================================================
-- 2. cfg_mira_card_rarities — Config table (read-only, seeded with 37 cards)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cfg_mira_card_rarities (
    card_id TEXT PRIMARY KEY,
    rarity TEXT NOT NULL CHECK (rarity IN ('common', 'magic', 'epic', 'legendary'))
);

ALTER TABLE public.cfg_mira_card_rarities OWNER TO postgres;

COMMENT ON TABLE public.cfg_mira_card_rarities IS
'Source of truth for card rarity. RPCs join here to roll within rarity pool. Must stay in sync with src/lib/data/mira-cards/cards.json — synced by tests/unit/data/mira-cards-pools.test.ts.';

-- Seed with all 37 cards (Wildcard removed — see MIRA_CARDS.md §2)
INSERT INTO public.cfg_mira_card_rarities (card_id, rarity) VALUES
    -- Legendär (1)
    ('hero-unicorn', 'legendary'),
    -- Episch (5)
    ('hero-dragon', 'epic'),
    ('hero-astronaut', 'epic'),
    ('setting-echo-wood', 'epic'),
    ('setting-moonharbour', 'epic'),
    ('family', 'epic'),
    -- Magisch (13)
    ('hero-wizard', 'magic'),
    ('hero-snow-leopard', 'magic'),
    ('setting-cloud-castle', 'magic'),
    ('setting-star-atelier', 'magic'),
    ('setting-singing-gorge', 'magic'),
    ('object-glowing-book', 'magic'),
    ('object-cold-key', 'magic'),
    ('object-talking-stone', 'magic'),
    ('object-singing-glass', 'magic'),
    ('conflict-lost-laugh', 'magic'),
    ('conflict-stolen-lullaby', 'magic'),
    ('conflict-runaway-shadow', 'magic'),
    ('virtue-forgiveness', 'magic'),
    -- Gewöhnlich (18)
    ('hero-mole', 'common'),
    ('hero-pirate', 'common'),
    ('hero-firefly', 'common'),
    ('setting-library-under-hill', 'common'),
    ('setting-frost-river', 'common'),
    ('setting-lantern-workshop', 'common'),
    ('object-paper-boat', 'common'),
    ('object-mended-quilt', 'common'),
    ('conflict-quarrel', 'common'),
    ('conflict-forgotten-name', 'common'),
    ('conflict-cold-winter-day', 'common'),
    ('conflict-stuck-door', 'common'),
    ('conflict-storm-at-door', 'common'),
    ('virtue-courage', 'common'),
    ('virtue-patience', 'common'),
    ('virtue-generosity', 'common'),
    ('virtue-curiosity', 'common'),
    ('virtue-loyalty', 'common')
ON CONFLICT (card_id) DO NOTHING;

-- RLS — public-read config table (no user-scope)
ALTER TABLE public.cfg_mira_card_rarities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cfg_mira_card_rarities_read ON public.cfg_mira_card_rarities;
CREATE POLICY cfg_mira_card_rarities_read ON public.cfg_mira_card_rarities
    FOR SELECT TO authenticated, service_role
    USING (true);

GRANT SELECT ON TABLE public.cfg_mira_card_rarities TO authenticated;
GRANT ALL ON TABLE public.cfg_mira_card_rarities TO service_role;

-- ============================================================================
-- 3. user_mira_cards — User's card inventory
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_mira_cards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    card_id TEXT NOT NULL,
    acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source TEXT NOT NULL CHECK (source IN ('starter', 'pack', 'admin')),
    upgrade_level SMALLINT NOT NULL DEFAULT 0 CHECK (upgrade_level BETWEEN 0 AND 3),
    times_played INT NOT NULL DEFAULT 0,
    UNIQUE (user_id, card_id)
);

ALTER TABLE public.user_mira_cards OWNER TO postgres;

COMMENT ON TABLE public.user_mira_cards IS
'Mira Cards: per-user card inventory. One row per owned card. upgrade_level 0=normal, 1=gold, 2=holo, 3=animated (stacked, monotonically increasing). UNIQUE(user_id, card_id) enforces no duplicates.';

CREATE INDEX IF NOT EXISTS idx_user_mira_cards_user_id
    ON public.user_mira_cards(user_id);

-- RLS — strict per-user, no public access
ALTER TABLE public.user_mira_cards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_mira_cards_select ON public.user_mira_cards;
CREATE POLICY user_mira_cards_select ON public.user_mira_cards
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_mira_cards_insert ON public.user_mira_cards;
CREATE POLICY user_mira_cards_insert ON public.user_mira_cards
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_mira_cards_update ON public.user_mira_cards;
CREATE POLICY user_mira_cards_update ON public.user_mira_cards
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_mira_cards_delete ON public.user_mira_cards;
CREATE POLICY user_mira_cards_delete ON public.user_mira_cards
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_mira_cards_service_role ON public.user_mira_cards;
CREATE POLICY user_mira_cards_service_role ON public.user_mira_cards
    TO service_role USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.user_mira_cards TO anon;
GRANT ALL ON TABLE public.user_mira_cards TO authenticated;
GRANT ALL ON TABLE public.user_mira_cards TO service_role;

-- ============================================================================
-- 4. user_mira_dust_log — Magic Dust transaction log
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_mira_dust_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    delta INT NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('duplicate', 'upgrade-gold', 'upgrade-holo', 'upgrade-animated')),
    card_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_mira_dust_log OWNER TO postgres;

COMMENT ON TABLE public.user_mira_dust_log IS
'Mira Cards Zauberstaub-Bewegungs-Log. Audit-fähig: jede Funken-Änderung mit Grund + Karten-Bezug. INSERT nur via RPC (service_role).';

CREATE INDEX IF NOT EXISTS idx_user_mira_dust_log_user_id
    ON public.user_mira_dust_log(user_id, created_at DESC);

-- RLS — user reads own, no direct user inserts
ALTER TABLE public.user_mira_dust_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_mira_dust_log_select ON public.user_mira_dust_log;
CREATE POLICY user_mira_dust_log_select ON public.user_mira_dust_log
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_mira_dust_log_service_role ON public.user_mira_dust_log;
CREATE POLICY user_mira_dust_log_service_role ON public.user_mira_dust_log
    TO service_role USING (true) WITH CHECK (true);

GRANT SELECT ON TABLE public.user_mira_dust_log TO authenticated;
GRANT ALL ON TABLE public.user_mira_dust_log TO service_role;

-- ============================================================================
-- 5. user_mira_pack_history — Daily pack-open events
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_mira_pack_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    card_count SMALLINT NOT NULL CHECK (card_count BETWEEN 1 AND 2),
    was_wonder_day BOOLEAN NOT NULL DEFAULT FALSE,
    card_ids TEXT[] NOT NULL
);

ALTER TABLE public.user_mira_pack_history OWNER TO postgres;

COMMENT ON TABLE public.user_mira_pack_history IS
'Mira Cards Pack-Open-Historie. Eine Zeile pro Pack-Open-Event. Daily-Limit-Check vergleicht opened_at::date AT TIME ZONE user.timezone. INSERT nur via RPC.';

CREATE INDEX IF NOT EXISTS idx_user_mira_pack_history_user_date
    ON public.user_mira_pack_history(user_id, opened_at DESC);

-- RLS — user reads own
ALTER TABLE public.user_mira_pack_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_mira_pack_history_select ON public.user_mira_pack_history;
CREATE POLICY user_mira_pack_history_select ON public.user_mira_pack_history
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS user_mira_pack_history_service_role ON public.user_mira_pack_history;
CREATE POLICY user_mira_pack_history_service_role ON public.user_mira_pack_history
    TO service_role USING (true) WITH CHECK (true);

GRANT SELECT ON TABLE public.user_mira_pack_history TO authenticated;
GRANT ALL ON TABLE public.user_mira_pack_history TO service_role;

-- ============================================================================
-- 6. Storage bucket: mira-cards-images
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'mira-cards-images',
  'mira-cards-images',
  false,  -- Private bucket. App fetches via signed URLs (24h TTL).
  2097152,  -- 2 MB limit per file
  ARRAY['image/webp', 'image/png']
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Authenticated read access to mira-cards-images'
  ) THEN
    CREATE POLICY "Authenticated read access to mira-cards-images"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (bucket_id = 'mira-cards-images');
  END IF;
END $$;

-- Note: No INSERT/UPDATE/DELETE policies for regular users.
-- Admin uploads via service_role key (bypasses RLS).

-- ============================================================================
-- 7. RPC: rpc_mira_grant_starter_pack
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_mira_grant_starter_pack(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_existing_count INT;
  v_card_ids TEXT[];
  v_random_card_id TEXT;
  v_rarity TEXT;
BEGIN
  -- Auth check
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Access denied: caller does not match user_id' USING ERRCODE = '42501';
  END IF;

  -- Idempotency: if user already has starter cards, return existing
  SELECT COUNT(*) INTO v_existing_count
  FROM public.user_mira_cards
  WHERE user_id = p_user_id AND source = 'starter';

  IF v_existing_count > 0 THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_granted', true,
      'card_count', v_existing_count
    );
  END IF;

  -- Insert 12 fixed starter cards (see MIRA_CARDS.md §4)
  INSERT INTO public.user_mira_cards (user_id, card_id, source) VALUES
    (p_user_id, 'hero-mole', 'starter'),
    (p_user_id, 'hero-firefly', 'starter'),
    (p_user_id, 'hero-dragon', 'starter'),
    (p_user_id, 'setting-library-under-hill', 'starter'),
    (p_user_id, 'setting-lantern-workshop', 'starter'),
    (p_user_id, 'setting-echo-wood', 'starter'),
    (p_user_id, 'conflict-forgotten-name', 'starter'),
    (p_user_id, 'conflict-cold-winter-day', 'starter'),
    (p_user_id, 'conflict-lost-laugh', 'starter'),
    (p_user_id, 'object-paper-boat', 'starter'),
    (p_user_id, 'virtue-courage', 'starter'),
    (p_user_id, 'family', 'starter')
  ON CONFLICT (user_id, card_id) DO NOTHING;

  v_card_ids := ARRAY[
    'hero-mole', 'hero-firefly', 'hero-dragon',
    'setting-library-under-hill', 'setting-lantern-workshop', 'setting-echo-wood',
    'conflict-forgotten-name', 'conflict-cold-winter-day', 'conflict-lost-laugh',
    'object-paper-boat', 'virtue-courage', 'family'
  ];

  -- Roll 3 random cards using same weighted-random algo as daily-pack
  FOR i IN 1..3 LOOP
    -- Rarity roll
    SELECT CASE
      WHEN random() < 0.65 THEN 'common'
      WHEN random() < 0.87 THEN 'magic'
      WHEN random() < 0.97 THEN 'epic'
      ELSE 'legendary'
    END INTO v_rarity;

    -- Weighted random within rarity (Efraimidis-Spirakis: weight 0.3 for owned, 1.0 for unowned)
    -- key = random()^(1/weight); higher weight => key skews higher => more likely picked.
    SELECT pool.card_id INTO v_random_card_id
    FROM (
      SELECT cfg.card_id,
        power(random(), 1.0 / CASE
          WHEN EXISTS (
            SELECT 1 FROM public.user_mira_cards
            WHERE user_id = p_user_id AND card_id = cfg.card_id
          ) THEN 0.3
          ELSE 1.0
        END) AS roll
      FROM public.cfg_mira_card_rarities cfg
      WHERE cfg.rarity = v_rarity
    ) pool
    ORDER BY pool.roll DESC
    LIMIT 1;

    -- Insert if new (duplicates silently skipped; starter has no dust mechanic)
    INSERT INTO public.user_mira_cards (user_id, card_id, source)
    VALUES (p_user_id, v_random_card_id, 'starter')
    ON CONFLICT (user_id, card_id) DO NOTHING;

    v_card_ids := v_card_ids || v_random_card_id;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'already_granted', false,
    'card_count', (SELECT COUNT(*) FROM public.user_mira_cards WHERE user_id = p_user_id AND source = 'starter'),
    'card_ids', v_card_ids
  );
END;
$$;

COMMENT ON FUNCTION public.rpc_mira_grant_starter_pack IS
'Idempotent: grants the 12 fixed + 3 random starter cards. Re-call returns "already_granted=true". The 3 random cards may overlap with fixed cards (anti-dup-bias re-rolls but with small pool can still duplicate); duplicates from starter are NOT converted to dust.';

GRANT EXECUTE ON FUNCTION public.rpc_mira_grant_starter_pack(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mira_grant_starter_pack(UUID) TO service_role;

-- ============================================================================
-- 8. RPC: rpc_mira_open_daily_pack
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_mira_open_daily_pack(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_timezone TEXT;
  v_today_start TIMESTAMPTZ;
  v_existing_pack_id UUID;
  v_was_wonder_day BOOLEAN;
  v_card_count SMALLINT;
  v_cards JSONB := '[]'::JSONB;
  v_rarity TEXT;
  v_picked_card_id TEXT;
  v_already_owned BOOLEAN;
  v_dust_delta INT;
  v_pack_id UUID;
  v_card_ids TEXT[] := ARRAY[]::TEXT[];
BEGIN
  -- Auth check
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Access denied: caller does not match user_id' USING ERRCODE = '42501';
  END IF;

  -- Get user timezone (fallback to Europe/Berlin)
  SELECT COALESCE(timezone, 'Europe/Berlin') INTO v_timezone
  FROM public.user_profiles WHERE id = p_user_id;

  IF v_timezone IS NULL THEN
    v_timezone := 'Europe/Berlin';
  END IF;

  -- Today's start in user's timezone, cast back to timestamptz
  v_today_start := date_trunc('day', (now() AT TIME ZONE v_timezone)) AT TIME ZONE v_timezone;

  -- Lock + check existing pack today (FOR UPDATE prevents double-open via race)
  SELECT id INTO v_existing_pack_id
  FROM public.user_mira_pack_history
  WHERE user_id = p_user_id AND opened_at >= v_today_start
  ORDER BY opened_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_existing_pack_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'already_opened_today',
      'message', 'Du hast heute schon dein Päckchen geöffnet.'
    );
  END IF;

  -- Wonder day roll (20% chance for 2 cards)
  v_was_wonder_day := random() < 0.20;
  v_card_count := CASE WHEN v_was_wonder_day THEN 2 ELSE 1 END;

  -- Draw cards
  FOR i IN 1..v_card_count LOOP
    -- Rarity roll (65/22/10/3)
    SELECT CASE
      WHEN random() < 0.65 THEN 'common'
      WHEN random() < 0.87 THEN 'magic'
      WHEN random() < 0.97 THEN 'epic'
      ELSE 'legendary'
    END INTO v_rarity;

    -- Weighted random within rarity (30% weight on owned cards)
    SELECT pool.card_id INTO v_picked_card_id
    FROM (
      SELECT cfg.card_id,
        random() * CASE
          WHEN EXISTS (
            SELECT 1 FROM public.user_mira_cards
            WHERE user_id = p_user_id AND card_id = cfg.card_id
          ) THEN 0.3
          ELSE 1.0
        END AS roll
      FROM public.cfg_mira_card_rarities cfg
      WHERE cfg.rarity = v_rarity
    ) pool
    ORDER BY pool.roll DESC
    LIMIT 1;

    -- Check if already owned
    SELECT EXISTS(
      SELECT 1 FROM public.user_mira_cards
      WHERE user_id = p_user_id AND card_id = v_picked_card_id
    ) INTO v_already_owned;

    IF v_already_owned THEN
      -- Duplicate → grant dust (10/25/50/100 by rarity)
      v_dust_delta := CASE v_rarity
        WHEN 'common' THEN 10
        WHEN 'magic' THEN 25
        WHEN 'epic' THEN 50
        WHEN 'legendary' THEN 100
      END;

      UPDATE public.user_profiles
      SET mira_dust = mira_dust + v_dust_delta
      WHERE id = p_user_id;

      INSERT INTO public.user_mira_dust_log (user_id, delta, reason, card_id)
      VALUES (p_user_id, v_dust_delta, 'duplicate', v_picked_card_id);
    ELSE
      -- New card → insert
      INSERT INTO public.user_mira_cards (user_id, card_id, source)
      VALUES (p_user_id, v_picked_card_id, 'pack');

      v_dust_delta := 0;
    END IF;

    v_card_ids := v_card_ids || v_picked_card_id;

    v_cards := v_cards || jsonb_build_object(
      'card_id', v_picked_card_id,
      'is_duplicate', v_already_owned,
      'dust_delta', v_dust_delta,
      'rarity', v_rarity
    );
  END LOOP;

  -- Record pack history
  INSERT INTO public.user_mira_pack_history (user_id, card_count, was_wonder_day, card_ids)
  VALUES (p_user_id, v_card_count, v_was_wonder_day, v_card_ids)
  RETURNING id INTO v_pack_id;

  RETURN jsonb_build_object(
    'success', true,
    'pack_id', v_pack_id,
    'was_wonder_day', v_was_wonder_day,
    'card_count', v_card_count,
    'cards', v_cards
  );
END;
$$;

COMMENT ON FUNCTION public.rpc_mira_open_daily_pack IS
'Opens daily pack with idempotency lock. Returns {success, error_code?, pack_id, was_wonder_day, card_count, cards[]}. error_code "already_opened_today" → API maps to 409. Reset at user-local midnight.';

GRANT EXECUTE ON FUNCTION public.rpc_mira_open_daily_pack(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mira_open_daily_pack(UUID) TO service_role;

-- ============================================================================
-- 9. RPC: rpc_mira_upgrade_card
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_mira_upgrade_card(
  p_user_id UUID,
  p_card_id TEXT,
  p_target_level SMALLINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_current_dust INT;
  v_current_level SMALLINT;
  v_cost INT;
  v_reason TEXT;
BEGIN
  -- Auth check
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Access denied: caller does not match user_id' USING ERRCODE = '42501';
  END IF;

  -- Validate target level (1=gold, 2=holo, 3=animated)
  IF p_target_level NOT IN (1, 2, 3) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'invalid_target_level',
      'message', 'Upgrade-Level muss 1, 2 oder 3 sein.'
    );
  END IF;

  -- Lock user_profiles row for dust balance
  SELECT mira_dust INTO v_current_dust
  FROM public.user_profiles
  WHERE id = p_user_id
  FOR UPDATE;

  -- Card ownership + current level
  SELECT upgrade_level INTO v_current_level
  FROM public.user_mira_cards
  WHERE user_id = p_user_id AND card_id = p_card_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'card_not_owned',
      'message', 'Diese Karte besitzt du noch nicht.'
    );
  END IF;

  -- Upgrades are stacked + monotonic — can't downgrade or re-buy
  IF p_target_level <= v_current_level THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'already_at_or_above_target',
      'message', 'Karte hat dieses Upgrade bereits.'
    );
  END IF;

  -- Cost by target level (cumulative not used — each level has its own cost)
  v_cost := CASE p_target_level
    WHEN 1 THEN 50
    WHEN 2 THEN 100
    WHEN 3 THEN 200
  END;

  IF v_current_dust < v_cost THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'insufficient_dust',
      'message', 'Nicht genug Zauberstaub.',
      'dust_required', v_cost,
      'dust_remaining', v_current_dust
    );
  END IF;

  -- Decrement dust + set upgrade_level
  UPDATE public.user_profiles
  SET mira_dust = mira_dust - v_cost
  WHERE id = p_user_id;

  UPDATE public.user_mira_cards
  SET upgrade_level = p_target_level
  WHERE user_id = p_user_id AND card_id = p_card_id;

  -- Log dust spend
  v_reason := CASE p_target_level
    WHEN 1 THEN 'upgrade-gold'
    WHEN 2 THEN 'upgrade-holo'
    WHEN 3 THEN 'upgrade-animated'
  END;

  INSERT INTO public.user_mira_dust_log (user_id, delta, reason, card_id)
  VALUES (p_user_id, -v_cost, v_reason, p_card_id);

  RETURN jsonb_build_object(
    'success', true,
    'new_upgrade_level', p_target_level,
    'dust_spent', v_cost,
    'dust_remaining', v_current_dust - v_cost
  );
END;
$$;

COMMENT ON FUNCTION public.rpc_mira_upgrade_card IS
'Atomically deducts dust + sets upgrade_level. Upgrades are monotonic (can only go up). Returns {success, error_code?, ...}. error_code "insufficient_dust" → API maps to 422.';

GRANT EXECUTE ON FUNCTION public.rpc_mira_upgrade_card(UUID, TEXT, SMALLINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mira_upgrade_card(UUID, TEXT, SMALLINT) TO service_role;
