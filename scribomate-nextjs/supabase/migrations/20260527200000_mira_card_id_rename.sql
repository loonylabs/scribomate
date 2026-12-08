-- ============================================================================
-- Mira Cards — rename 25 card IDs to include character names.
--
-- Pattern: hero-dragon → hero-dragon-borian, object-compass → object-compass-sirius, …
-- All 25 cards in cfg_mira_card_rarities, user_mira_cards, user_mira_dust_log,
-- user_mira_pack_history, and rpc_mira_grant_starter_pack (starter-pack fixed list)
-- are updated atomically.
--
-- Rationale: IDs now encode the character name so card references in code,
-- data files, and DB are self-documenting.
-- ============================================================================

-- 1. cfg_mira_card_rarities (PK = card_id) ------------------------------------
--    Use a temporary name to avoid PK collisions if two cards swap IDs.
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-dragon-borian'          WHERE card_id = 'hero-dragon';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-mole-mortimer'          WHERE card_id = 'hero-mole';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-astronaut-mara'         WHERE card_id = 'hero-astronaut';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-pirate-finn'            WHERE card_id = 'hero-pirate';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-snow-leopard-nuru'      WHERE card_id = 'hero-snow-leopard';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-wizard-wim'             WHERE card_id = 'hero-wizard';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-firefly-pim'            WHERE card_id = 'hero-firefly';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-unicorn-senna'          WHERE card_id = 'hero-unicorn';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-king-folkmar'           WHERE card_id = 'hero-king';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-village-girl-selma'     WHERE card_id = 'hero-village-girl';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-princess-isalin'        WHERE card_id = 'hero-princess';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-fox-filu'               WHERE card_id = 'hero-fox';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-owl-hoorn'              WHERE card_id = 'hero-owl';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-tailor-halvar'          WHERE card_id = 'hero-tailor';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-blacksmith-bregor'      WHERE card_id = 'hero-blacksmith';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-baker-greta'            WHERE card_id = 'hero-baker';
UPDATE public.cfg_mira_card_rarities SET card_id = 'hero-twins-lin-lev'          WHERE card_id = 'hero-twins';
UPDATE public.cfg_mira_card_rarities SET card_id = 'object-compass-sirius'       WHERE card_id = 'object-compass';
UPDATE public.cfg_mira_card_rarities SET card_id = 'object-wand-filidor'         WHERE card_id = 'object-wand';
UPDATE public.cfg_mira_card_rarities SET card_id = 'object-spectacles-klar'      WHERE card_id = 'object-spectacles';
UPDATE public.cfg_mira_card_rarities SET card_id = 'object-walkie-talkie-echo'   WHERE card_id = 'object-walkie-talkie';
UPDATE public.cfg_mira_card_rarities SET card_id = 'object-paintbox-pinselo'     WHERE card_id = 'object-paintbox';
UPDATE public.cfg_mira_card_rarities SET card_id = 'object-telescope-weit'       WHERE card_id = 'object-telescope';
UPDATE public.cfg_mira_card_rarities SET card_id = 'object-treasure-chest-goldon' WHERE card_id = 'object-treasure-chest';
UPDATE public.cfg_mira_card_rarities SET card_id = 'object-secret-letter-faltli' WHERE card_id = 'object-secret-letter';

-- 2. user_mira_cards ----------------------------------------------------------
UPDATE public.user_mira_cards SET card_id = 'hero-dragon-borian'          WHERE card_id = 'hero-dragon';
UPDATE public.user_mira_cards SET card_id = 'hero-mole-mortimer'          WHERE card_id = 'hero-mole';
UPDATE public.user_mira_cards SET card_id = 'hero-astronaut-mara'         WHERE card_id = 'hero-astronaut';
UPDATE public.user_mira_cards SET card_id = 'hero-pirate-finn'            WHERE card_id = 'hero-pirate';
UPDATE public.user_mira_cards SET card_id = 'hero-snow-leopard-nuru'      WHERE card_id = 'hero-snow-leopard';
UPDATE public.user_mira_cards SET card_id = 'hero-wizard-wim'             WHERE card_id = 'hero-wizard';
UPDATE public.user_mira_cards SET card_id = 'hero-firefly-pim'            WHERE card_id = 'hero-firefly';
UPDATE public.user_mira_cards SET card_id = 'hero-unicorn-senna'          WHERE card_id = 'hero-unicorn';
UPDATE public.user_mira_cards SET card_id = 'hero-king-folkmar'           WHERE card_id = 'hero-king';
UPDATE public.user_mira_cards SET card_id = 'hero-village-girl-selma'     WHERE card_id = 'hero-village-girl';
UPDATE public.user_mira_cards SET card_id = 'hero-princess-isalin'        WHERE card_id = 'hero-princess';
UPDATE public.user_mira_cards SET card_id = 'hero-fox-filu'               WHERE card_id = 'hero-fox';
UPDATE public.user_mira_cards SET card_id = 'hero-owl-hoorn'              WHERE card_id = 'hero-owl';
UPDATE public.user_mira_cards SET card_id = 'hero-tailor-halvar'          WHERE card_id = 'hero-tailor';
UPDATE public.user_mira_cards SET card_id = 'hero-blacksmith-bregor'      WHERE card_id = 'hero-blacksmith';
UPDATE public.user_mira_cards SET card_id = 'hero-baker-greta'            WHERE card_id = 'hero-baker';
UPDATE public.user_mira_cards SET card_id = 'hero-twins-lin-lev'          WHERE card_id = 'hero-twins';
UPDATE public.user_mira_cards SET card_id = 'object-compass-sirius'       WHERE card_id = 'object-compass';
UPDATE public.user_mira_cards SET card_id = 'object-wand-filidor'         WHERE card_id = 'object-wand';
UPDATE public.user_mira_cards SET card_id = 'object-spectacles-klar'      WHERE card_id = 'object-spectacles';
UPDATE public.user_mira_cards SET card_id = 'object-walkie-talkie-echo'   WHERE card_id = 'object-walkie-talkie';
UPDATE public.user_mira_cards SET card_id = 'object-paintbox-pinselo'     WHERE card_id = 'object-paintbox';
UPDATE public.user_mira_cards SET card_id = 'object-telescope-weit'       WHERE card_id = 'object-telescope';
UPDATE public.user_mira_cards SET card_id = 'object-treasure-chest-goldon' WHERE card_id = 'object-treasure-chest';
UPDATE public.user_mira_cards SET card_id = 'object-secret-letter-faltli' WHERE card_id = 'object-secret-letter';

-- 3. user_mira_dust_log (card_id is nullable) ---------------------------------
UPDATE public.user_mira_dust_log SET card_id = 'hero-dragon-borian'          WHERE card_id = 'hero-dragon';
UPDATE public.user_mira_dust_log SET card_id = 'hero-mole-mortimer'          WHERE card_id = 'hero-mole';
UPDATE public.user_mira_dust_log SET card_id = 'hero-astronaut-mara'         WHERE card_id = 'hero-astronaut';
UPDATE public.user_mira_dust_log SET card_id = 'hero-pirate-finn'            WHERE card_id = 'hero-pirate';
UPDATE public.user_mira_dust_log SET card_id = 'hero-snow-leopard-nuru'      WHERE card_id = 'hero-snow-leopard';
UPDATE public.user_mira_dust_log SET card_id = 'hero-wizard-wim'             WHERE card_id = 'hero-wizard';
UPDATE public.user_mira_dust_log SET card_id = 'hero-firefly-pim'            WHERE card_id = 'hero-firefly';
UPDATE public.user_mira_dust_log SET card_id = 'hero-unicorn-senna'          WHERE card_id = 'hero-unicorn';
UPDATE public.user_mira_dust_log SET card_id = 'hero-king-folkmar'           WHERE card_id = 'hero-king';
UPDATE public.user_mira_dust_log SET card_id = 'hero-village-girl-selma'     WHERE card_id = 'hero-village-girl';
UPDATE public.user_mira_dust_log SET card_id = 'hero-princess-isalin'        WHERE card_id = 'hero-princess';
UPDATE public.user_mira_dust_log SET card_id = 'hero-fox-filu'               WHERE card_id = 'hero-fox';
UPDATE public.user_mira_dust_log SET card_id = 'hero-owl-hoorn'              WHERE card_id = 'hero-owl';
UPDATE public.user_mira_dust_log SET card_id = 'hero-tailor-halvar'          WHERE card_id = 'hero-tailor';
UPDATE public.user_mira_dust_log SET card_id = 'hero-blacksmith-bregor'      WHERE card_id = 'hero-blacksmith';
UPDATE public.user_mira_dust_log SET card_id = 'hero-baker-greta'            WHERE card_id = 'hero-baker';
UPDATE public.user_mira_dust_log SET card_id = 'hero-twins-lin-lev'          WHERE card_id = 'hero-twins';
UPDATE public.user_mira_dust_log SET card_id = 'object-compass-sirius'       WHERE card_id = 'object-compass';
UPDATE public.user_mira_dust_log SET card_id = 'object-wand-filidor'         WHERE card_id = 'object-wand';
UPDATE public.user_mira_dust_log SET card_id = 'object-spectacles-klar'      WHERE card_id = 'object-spectacles';
UPDATE public.user_mira_dust_log SET card_id = 'object-walkie-talkie-echo'   WHERE card_id = 'object-walkie-talkie';
UPDATE public.user_mira_dust_log SET card_id = 'object-paintbox-pinselo'     WHERE card_id = 'object-paintbox';
UPDATE public.user_mira_dust_log SET card_id = 'object-telescope-weit'       WHERE card_id = 'object-telescope';
UPDATE public.user_mira_dust_log SET card_id = 'object-treasure-chest-goldon' WHERE card_id = 'object-treasure-chest';
UPDATE public.user_mira_dust_log SET card_id = 'object-secret-letter-faltli' WHERE card_id = 'object-secret-letter';

-- 4. user_mira_pack_history (card_ids is TEXT[]) ------------------------------
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-dragon',           'hero-dragon-borian');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-mole',             'hero-mole-mortimer');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-astronaut',        'hero-astronaut-mara');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-pirate',           'hero-pirate-finn');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-snow-leopard',     'hero-snow-leopard-nuru');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-wizard',           'hero-wizard-wim');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-firefly',          'hero-firefly-pim');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-unicorn',          'hero-unicorn-senna');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-king',             'hero-king-folkmar');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-village-girl',     'hero-village-girl-selma');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-princess',         'hero-princess-isalin');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-fox',              'hero-fox-filu');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-owl',              'hero-owl-hoorn');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-tailor',           'hero-tailor-halvar');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-blacksmith',       'hero-blacksmith-bregor');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-baker',            'hero-baker-greta');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'hero-twins',            'hero-twins-lin-lev');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'object-compass',        'object-compass-sirius');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'object-wand',           'object-wand-filidor');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'object-spectacles',     'object-spectacles-klar');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'object-walkie-talkie',  'object-walkie-talkie-echo');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'object-paintbox',       'object-paintbox-pinselo');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'object-telescope',      'object-telescope-weit');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'object-treasure-chest', 'object-treasure-chest-goldon');
UPDATE public.user_mira_pack_history SET card_ids = array_replace(card_ids, 'object-secret-letter',  'object-secret-letter-faltli');

-- 5. rpc_mira_grant_starter_pack — update 3 hero IDs in the fixed-12 list -----
--    Full function body copied from 20260526210001_mira_card_pool_expansion.sql,
--    with hero-mole → hero-mole-mortimer, hero-firefly → hero-firefly-pim,
--    hero-dragon → hero-dragon-borian.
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

  -- Insert 12 fixed starter cards (hero IDs updated to include character names).
  INSERT INTO public.user_mira_cards (user_id, card_id, source) VALUES
    (p_user_id, 'hero-mole-mortimer',         'starter'),
    (p_user_id, 'hero-firefly-pim',           'starter'),
    (p_user_id, 'hero-dragon-borian',         'starter'),
    (p_user_id, 'setting-library-under-hill', 'starter'),
    (p_user_id, 'setting-lantern-workshop',   'starter'),
    (p_user_id, 'setting-echo-wood',          'starter'),
    (p_user_id, 'setting-frost-river',        'starter'),
    (p_user_id, 'conflict-forgotten-name',    'starter'),
    (p_user_id, 'conflict-cold-winter-day',   'starter'),
    (p_user_id, 'conflict-lost-laugh',        'starter'),
    (p_user_id, 'object-paper-boat',          'starter'),
    (p_user_id, 'virtue-courage',             'starter')
  ON CONFLICT (user_id, card_id) DO NOTHING;

  v_card_ids := ARRAY[
    'hero-mole-mortimer', 'hero-firefly-pim', 'hero-dragon-borian',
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
'Idempotent: grants the 12 fixed + 3 random starter cards. Re-call returns "already_granted=true". 12 fixed cards rebalanced 2026-05-26: family removed, setting-frost-river added. Card IDs updated 2026-05-27 to include character names.';
