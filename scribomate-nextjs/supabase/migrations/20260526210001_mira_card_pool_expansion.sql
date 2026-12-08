-- ============================================================================
-- Mira Cards — pool expansion + starter-deck balance + starter-RPC fixup.
--
-- Three things bundled (single deploy unit because they're interdependent):
--
--   1. CREATE OR REPLACE rpc_mira_grant_starter_pack: drop the removed
--      `family` card from the fixed-12 list, replace it with
--      `setting-frost-river` so two existing CCC-pitches (mortimer-frost-
--      river-quarrel and senna-frost-river-stuck-door for users who later
--      pull hero-unicorn) become playable from day one. Also lets the
--      starter granter not crash for new users now that family is gone
--      from cfg_mira_card_rarities.
--
--   2. DELETE family from user_mira_cards so legacy decks (test users
--      only — feature is not live) don't carry a phantom card that no
--      longer exists in the card pool.
--
--   3. Seed 28 new cards into cfg_mira_card_rarities: 4 new legendaries,
--      5 new epics, 8 new magics, 11 new commons. Brings the rarity pool
--      from 36 → 64 cards. Matching cards.json + card-scenes.json
--      changes ship in the same commit.
--
-- After this migration regenerate types via `npm run db:gen-types`.
-- ============================================================================

-- 1. Replace the starter-pack RPC ----------------------------------------------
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

  -- Insert 12 fixed starter cards. Family removed (the card no longer
  -- exists). setting-frost-river replaces it so the 2 frost-river pitches
  -- become at least partially playable from day one.
  INSERT INTO public.user_mira_cards (user_id, card_id, source) VALUES
    (p_user_id, 'hero-mole', 'starter'),
    (p_user_id, 'hero-firefly', 'starter'),
    (p_user_id, 'hero-dragon', 'starter'),
    (p_user_id, 'setting-library-under-hill', 'starter'),
    (p_user_id, 'setting-lantern-workshop', 'starter'),
    (p_user_id, 'setting-echo-wood', 'starter'),
    (p_user_id, 'setting-frost-river', 'starter'),
    (p_user_id, 'conflict-forgotten-name', 'starter'),
    (p_user_id, 'conflict-cold-winter-day', 'starter'),
    (p_user_id, 'conflict-lost-laugh', 'starter'),
    (p_user_id, 'object-paper-boat', 'starter'),
    (p_user_id, 'virtue-courage', 'starter')
  ON CONFLICT (user_id, card_id) DO NOTHING;

  v_card_ids := ARRAY[
    'hero-mole', 'hero-firefly', 'hero-dragon',
    'setting-library-under-hill', 'setting-lantern-workshop', 'setting-echo-wood',
    'setting-frost-river',
    'conflict-forgotten-name', 'conflict-cold-winter-day', 'conflict-lost-laugh',
    'object-paper-boat', 'virtue-courage'
  ];

  -- Roll 3 random cards using same weighted-random algo as daily-pack
  FOR i IN 1..3 LOOP
    SELECT CASE
      WHEN random() < 0.65 THEN 'common'
      WHEN random() < 0.87 THEN 'magic'
      WHEN random() < 0.97 THEN 'epic'
      ELSE 'legendary'
    END INTO v_rarity;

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
'Idempotent: grants the 12 fixed + 3 random starter cards. Re-call returns "already_granted=true". 12 fixed cards rebalanced 2026-05-26: family removed, setting-frost-river added.';

-- 2. Cleanup phantom family cards from legacy decks ---------------------------
DELETE FROM public.user_mira_cards WHERE card_id = 'family';

-- 3. Seed 28 new cards into cfg_mira_card_rarities ----------------------------
INSERT INTO public.cfg_mira_card_rarities (card_id, rarity) VALUES
  -- New legendaries (4)
  ('hero-storyteller-eldra', 'legendary'),
  ('hero-sky-whale-tana', 'legendary'),
  ('setting-cloud-island', 'legendary'),
  ('conflict-forgotten-song', 'legendary'),
  -- New epics (5)
  ('hero-king', 'epic'),
  ('setting-high-mountain', 'epic'),
  ('conflict-sea-monster', 'epic'),
  ('object-wand', 'epic'),
  ('object-treasure-chest', 'epic'),
  -- New magics (8)
  ('hero-princess', 'magic'),
  ('hero-twins', 'magic'),
  ('setting-mirror-lake', 'magic'),
  ('setting-storm-peak', 'magic'),
  ('conflict-false-shadow', 'magic'),
  ('object-compass', 'magic'),
  ('object-paintbox', 'magic'),
  ('virtue-hope', 'magic'),
  -- New commons (11)
  ('hero-fox', 'common'),
  ('hero-owl', 'common'),
  ('hero-tailor', 'common'),
  ('hero-blacksmith', 'common'),
  ('hero-baker', 'common'),
  ('conflict-lost-path', 'common'),
  ('object-spectacles', 'common'),
  ('object-walkie-talkie', 'common'),
  ('object-telescope', 'common'),
  ('object-secret-letter', 'common'),
  ('virtue-strength', 'common')
ON CONFLICT (card_id) DO NOTHING;
