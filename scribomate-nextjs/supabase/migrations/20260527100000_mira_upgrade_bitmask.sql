-- ============================================================================
-- Mira Cards — switch upgrade_level from monotone (0..3) to bitmask (0..7).
--
-- Old semantics (monotone):
--   0 = none, 1 = gold, 2 = gold+holo, 3 = gold+holo+living
-- New semantics (bitmask):
--   bit 0 (1) = gold, bit 1 (2) = holo, bit 2 (4) = living
--   max value = 7 (all three independent)
--
-- The migration preserves intent: someone with old "level 2" had gold+holo,
-- so under bitmask they still have gold+holo. Single-table data update +
-- CHECK-constraint widening + RPC rewrite.
-- ============================================================================

-- 1. Widen the CHECK constraint to allow 0..7
ALTER TABLE public.user_mira_cards
  DROP CONSTRAINT IF EXISTS user_mira_cards_upgrade_level_check;

ALTER TABLE public.user_mira_cards
  ADD CONSTRAINT user_mira_cards_upgrade_level_check
  CHECK (upgrade_level BETWEEN 0 AND 7);

-- 2. Convert existing data: old 2 → new 3, old 3 → new 7. Old 0 and 1 stay.
UPDATE public.user_mira_cards SET upgrade_level = 3 WHERE upgrade_level = 2;
UPDATE public.user_mira_cards SET upgrade_level = 7 WHERE upgrade_level = 3;

COMMENT ON COLUMN public.user_mira_cards.upgrade_level IS
  'Bitmask: bit 0 (1) = gold frame, bit 1 (2) = glitter holo, bit 2 (4) = living card. Each flag bought independently, no required ordering.';

-- 3. Rewrite rpc_mira_upgrade_card to OR-into instead of replace.
--    Param renamed from p_target_level to p_upgrade_flag (1|2|4).
DROP FUNCTION IF EXISTS public.rpc_mira_upgrade_card(UUID, TEXT, SMALLINT);

CREATE OR REPLACE FUNCTION public.rpc_mira_upgrade_card(
  p_user_id UUID,
  p_card_id TEXT,
  p_upgrade_flag SMALLINT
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
  v_new_level SMALLINT;
BEGIN
  -- Auth check
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Access denied: caller does not match user_id' USING ERRCODE = '42501';
  END IF;

  -- Validate flag — only single-bit values 1, 2, 4 are accepted
  IF p_upgrade_flag NOT IN (1, 2, 4) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'invalid_upgrade_flag',
      'message', 'Upgrade-Flag muss 1 (Gold), 2 (Holo) oder 4 (Living) sein.'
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

  -- Already owned? (bitwise check)
  IF (v_current_level::INT & p_upgrade_flag::INT) <> 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error_code', 'already_owned',
      'message', 'Diese Aufwertung hast du bereits.'
    );
  END IF;

  -- Cost per flag
  v_cost := CASE p_upgrade_flag
    WHEN 1 THEN 50   -- gold
    WHEN 2 THEN 100  -- holo
    WHEN 4 THEN 200  -- living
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

  -- New level = current OR flag (bitwise)
  v_new_level := (v_current_level::INT | p_upgrade_flag::INT)::SMALLINT;

  UPDATE public.user_profiles
  SET mira_dust = mira_dust - v_cost
  WHERE id = p_user_id;

  UPDATE public.user_mira_cards
  SET upgrade_level = v_new_level
  WHERE user_id = p_user_id AND card_id = p_card_id;

  v_reason := CASE p_upgrade_flag
    WHEN 1 THEN 'upgrade-gold'
    WHEN 2 THEN 'upgrade-holo'
    WHEN 4 THEN 'upgrade-living'
  END;

  INSERT INTO public.user_mira_dust_log (user_id, delta, reason, card_id)
  VALUES (p_user_id, -v_cost, v_reason, p_card_id);

  RETURN jsonb_build_object(
    'success', true,
    'new_upgrade_level', v_new_level,
    'dust_spent', v_cost,
    'dust_remaining', v_current_dust - v_cost
  );
END;
$$;

COMMENT ON FUNCTION public.rpc_mira_upgrade_card IS
'Atomically deducts dust + ORs upgrade_flag into upgrade_level. Each flag bought independently (Gold=1, Holo=2, Living=4). Returns {success, error_code?, ...}. error_code "insufficient_dust" → API maps to 422, "already_owned" → caller skips.';

GRANT EXECUTE ON FUNCTION public.rpc_mira_upgrade_card(UUID, TEXT, SMALLINT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_mira_upgrade_card(UUID, TEXT, SMALLINT) TO service_role;
