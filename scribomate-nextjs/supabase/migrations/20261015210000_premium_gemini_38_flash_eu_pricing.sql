-- Premium LLM tier: gemini-3.5-flash -> gemini-3.8-flash, and text prices at
-- the EU (non-global) rate. Decided 2026-10-15.
--
-- DEPLOY ORDER: the deployed app must run @loonylabs/llm-middleware >= 2.32.1
-- before this migration reaches production. gemini-3.8-flash rejects thinking
-- level MINIMAL with an API validation error (Google model page, checked
-- 2026-10-15), and the premium use case generate-whiteboard-story-concept runs
-- with reasoningEffort 'none', which older middleware sends as MINIMAL.
--
-- Prices per 1M tokens, Vertex AI pricing page, "Non-global" rows, checked
-- 2026-10-15. Since 2026-07-01 GA Gemini 3+ models cost 10 % more on non-global
-- endpoints than on global; credits are derived 1:1 from these numbers.
--   gemini-3.1-flash-lite  input 0.275 / output 1.65   (was the global 0.25 / 1.50)
--   gemini-3.8-flash       input 1.65  / output 8.25   (regular price from
--     2027-01-01; the promotional rate until 2026-12-31 is paid as a 50 % credit
--     back by Google and is deliberately not passed into credits)
--
-- cfg_models lifecycle rule: the old row is deactivated, never deleted.

BEGIN;

-- 1. Free the premium slot (unique index on active (model_type, tier)).
UPDATE cfg_models
SET active = false, tier = NULL
WHERE model_name = 'gemini-3.5-flash';

-- 2. 3.8 Flash takes it. Capabilities and display are copied from the 3.5 Flash
--    row of this environment (region 'eu', no regionRotation), pricing replaced.
INSERT INTO cfg_models (
  model_name, provider, active, quality_score, speed_score, cost_score,
  model_type, capabilities, required_role, tier, display
)
SELECT
  'gemini-3.8-flash', provider, true, quality_score, speed_score, cost_score,
  model_type,
  jsonb_set(capabilities, '{pricing}', '{"inputPerMillion": 1.65, "outputPerMillion": 8.25}'::jsonb),
  'user', 'premium',
  jsonb_set(
    jsonb_set(display, '{description}', '"Gemini 3.8 Flash (GA, Vertex AI EU) - most capable model for complex creative work"'::jsonb),
    '{modelFamily}', '"gemini-3.8-flash"'::jsonb
  )
FROM cfg_models
WHERE model_name = 'gemini-3.5-flash'
ON CONFLICT (model_name) DO UPDATE
SET active = true,
    tier = 'premium',
    required_role = 'user',
    capabilities = jsonb_set(cfg_models.capabilities, '{pricing}', '{"inputPerMillion": 1.65, "outputPerMillion": 8.25}'::jsonb);

-- 3. 3.1 Flash-Lite at the EU price.
UPDATE cfg_models
SET capabilities = jsonb_set(capabilities, '{pricing}', '{"inputPerMillion": 0.275, "outputPerMillion": 1.65}'::jsonb)
WHERE model_name = 'gemini-3.1-flash-lite';

-- 4. Fail loudly instead of leaving a half-applied state.
DO $$
DECLARE
  premium_row record;
BEGIN
  SELECT model_name, capabilities INTO premium_row
  FROM cfg_models
  WHERE model_type = 'llm' AND tier = 'premium' AND active = true;

  IF premium_row.model_name IS DISTINCT FROM 'gemini-3.8-flash' THEN
    RAISE EXCEPTION 'premium tier is %, expected gemini-3.8-flash', premium_row.model_name;
  END IF;
  IF premium_row.capabilities->>'region' IS DISTINCT FROM 'eu' THEN
    RAISE EXCEPTION 'gemini-3.8-flash region is %, expected eu', premium_row.capabilities->>'region';
  END IF;
  IF premium_row.capabilities ? 'regionRotation' THEN
    RAISE EXCEPTION 'gemini-3.8-flash must not carry a regionRotation (EU residency contract)';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM cfg_models
    WHERE model_name = 'gemini-3.1-flash-lite'
      AND (capabilities->'pricing'->>'outputPerMillion')::numeric = 1.65
  ) THEN
    RAISE EXCEPTION 'gemini-3.1-flash-lite pricing was not updated';
  END IF;
END $$;

COMMIT;
