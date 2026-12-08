-- Standard image model: gemini-2.5-flash-image -> Gemini 3.1 Flash Image
-- (cfg_models row 'gemini-flash-image-2'), on the EU multi-region. Decided
-- 2026-10-15; Google retires gemini-2.5-flash-image on Vertex on 2027-03-15.
--
-- DEPLOY ORDER: the deployed app must run @loonylabs/tti-middleware >= 1.16.0
-- before this migration reaches production. Older middleware lists
-- gemini-flash-image-2 as global-only and sends every request to the `global`
-- endpoint — no EU data residency, and nothing fails. Guard:
-- tests/unit/tti/flashImageEuRoutingGuard.test.ts.
--
-- Region: Google's locations page (checked 2026-10-15) lists Gemini 3.1 Flash
-- Image for the multi-regions eu and us plus global, for no single region. The
-- row is pinned to 'eu' WITHOUT a regionRotation (a rotation walks single
-- regions, which do not serve this model).
--
-- Price: EU (non-global) image output $66 per 1M tokens, a 1K image = 1120
-- tokens -> $0.0739, stored as 0.074 (Vertex AI pricing page, checked
-- 2026-10-15). Was $0.039 for gemini-2.5-flash-image. Reference-image and prompt
-- input (~$0.0006 per reference image) stays unpriced, as before for Gemini.
--
-- cfg_models lifecycle rule: the old row is deactivated, never deleted.

BEGIN;

-- 1. Retire 2.5 Flash Image (frees the standard slot; its regionRotation goes
--    with it, so no active t2image row carries a rotation afterwards).
UPDATE cfg_models
SET active = false, tier = NULL
WHERE model_name = 'gemini-2.5-flash-image';

-- 2. Promote the admin row for Gemini 3.1 Flash Image to the user-facing
--    standard model, pinned to the EU multi-region at the EU price.
UPDATE cfg_models
SET required_role = 'user',
    tier = 'standard',
    active = true,
    capabilities = (capabilities - 'regionRotation')
      || '{"region": "eu", "pricing": {"currency": "USD", "perImage": 0.074}}'::jsonb,
    display = jsonb_set(
      display, '{description}',
      '"Gemini 3.1 Flash Image via Vertex AI (EU multi-region) - improved text rendering, enhanced character consistency (5 chars + 14 objects)"'::jsonb
    )
WHERE model_name = 'gemini-flash-image-2';

-- 3. Fail loudly instead of leaving a half-applied state.
DO $$
DECLARE
  std record;
BEGIN
  SELECT model_name, required_role, capabilities INTO std
  FROM cfg_models
  WHERE model_type = 't2image' AND tier = 'standard' AND active = true;

  IF std.model_name IS DISTINCT FROM 'gemini-flash-image-2' THEN
    RAISE EXCEPTION 'standard image tier is %, expected gemini-flash-image-2', std.model_name;
  END IF;
  IF std.required_role IS DISTINCT FROM 'user' THEN
    RAISE EXCEPTION 'gemini-flash-image-2 role is %, expected user', std.required_role;
  END IF;
  IF std.capabilities->>'region' IS DISTINCT FROM 'eu' THEN
    RAISE EXCEPTION 'gemini-flash-image-2 region is %, expected eu', std.capabilities->>'region';
  END IF;
  IF std.capabilities ? 'regionRotation' THEN
    RAISE EXCEPTION 'gemini-flash-image-2 must not carry a regionRotation';
  END IF;
  IF (std.capabilities->'pricing'->>'perImage')::numeric IS DISTINCT FROM 0.074 THEN
    RAISE EXCEPTION 'gemini-flash-image-2 perImage is %, expected 0.074', std.capabilities->'pricing'->>'perImage';
  END IF;
END $$;

COMMIT;
