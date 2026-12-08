-- =============================================================================
-- LLM EU-resident model mix: Kimi K2.5 (Bedrock) + Gemini 3.x (Vertex `eu`)
-- =============================================================================
-- Context:
--   Prior state ran ALL active Vertex LLM calls on `global`
--   (regionRotation {regions:["global"], fallback:"global"} applied as a global
--   singleton via initLLMRegionRotation) — NOT EU-resident. Two of three active
--   models were `-preview` (forced to `global` by the middleware regardless).
--
--   This migration establishes the EU-resident tier mix:
--     Preiswert (superBudget) = gemini-3.1-flash-lite  (Vertex, region 'eu')
--     Allround  (allround)    = moonshotai.kimi-k2.5    (Bedrock, eu-north-1)
--     Premium   (premium)     = gemini-3.5-flash        (Vertex, region 'eu')
--
--   gemini-3-flash-preview -> admin-only (non-EU diagnostic, still active).
--   gemini-3.1-pro-preview -> disabled (row kept for bill_usage_view joins).
--
--   regionRotation is removed from ALL active Vertex LLM rows so getLLMRegionRotation()
--   finds no config -> the rotation singleton stays inert -> the per-call
--   region:'eu' (from capabilities.region) wins and retries NEVER fall back to
--   `global` or a non-EU region. EU data residency for every regular-user call.
--
-- cfg_models lifecycle rule: models are NEVER deleted; tier slots are
--   freed via active=false / tier=NULL before the replacement takes the slot.
--   The partial unique index UNIQUE(model_type, tier) WHERE active=true requires
--   freeing a slot before inserting its replacement — hence the ordering below.
-- =============================================================================

BEGIN;

-- 1) Free the PREMIUM slot: disable gemini-3.1-pro-preview (non-EU preview).
UPDATE cfg_models
SET active = false,
    tier = NULL,
    capabilities = capabilities - 'regionRotation',
    updated_at = now()
WHERE model_name = 'gemini-3.1-pro-preview';

-- 2) Free the ALLROUND slot: gemini-3-flash-preview -> admin-only.
--    Stays active for admin diagnostics; strip regionRotation so it never
--    pollutes the Vertex rotation singleton (it is `-preview` => global anyway).
UPDATE cfg_models
SET required_role = 'admin',
    tier = NULL,
    capabilities = capabilities - 'regionRotation',
    updated_at = now()
WHERE model_name = 'gemini-3-flash-preview';

-- 3) PREISWERT (superBudget): gemini-3.1-flash-lite -> user-level, EU multi-region.
--    The GA model is served ONLY by the `eu` multi-region (single EU regions 404).
UPDATE cfg_models
SET required_role = 'user',
    capabilities = (capabilities - 'regionRotation') || '{"region":"eu"}'::jsonb,
    display = display || '{"shortName":"Preiswert"}'::jsonb,
    updated_at = now()
WHERE model_name = 'gemini-3.1-flash-lite';

-- 4) ALLROUND: Kimi K2.5 via AWS Bedrock (eu-north-1, In-Region-only).
--    Bedrock is text-only in the middleware (vision input dropped + warning).
INSERT INTO cfg_models (model_name, provider, model_type, tier, required_role, active,
                        quality_score, speed_score, cost_score, capabilities, display)
VALUES (
  'moonshotai.kimi-k2.5', 'bedrock', 'llm', 'allround', 'user', true,
  7, 7, 6,
  -- temperature.max = 1.0 + presets <= 1.0: AWS Bedrock Converse caps
  -- inferenceConfig.temperature at 1.0. These DB values keep the model-selector
  -- display honest for Kimi. The actual API-level guard (clamp temp/topP to [0,1])
  -- lives provider-side in @loonylabs/llm-middleware >= 2.29.2 (BedrockProvider).
  '{"tools":false,"vision":false,"streaming":true,"reasoning":true,"region":"eu-north-1",
    "pricing":{"inputPerMillion":0.72,"outputPerMillion":3.60},
    "temperature":{"max":1.0,"min":0.0,"default":0.7,"presets":{"wild":1.0,"balanced":0.6,"creative":0.85}}}'::jsonb,
  '{"shortName":"Allround","badges":["budget","fast"],"simpleMode":{"order":3},
    "modelFamily":"kimi-k2.5",
    "description":"Kimi K2.5 (AWS Bedrock, EU/eu-north-1) - strong all-rounder for everyday tasks",
    "descriptions":{"de":"Starker Allrounder - top Qualität für den Alltag (EU, AWS Bedrock)",
                    "en":"Strong all-rounder - excellent quality for everyday tasks (EU, AWS Bedrock)"}}'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  provider = EXCLUDED.provider, model_type = EXCLUDED.model_type, tier = EXCLUDED.tier,
  required_role = EXCLUDED.required_role, active = EXCLUDED.active,
  quality_score = EXCLUDED.quality_score, speed_score = EXCLUDED.speed_score, cost_score = EXCLUDED.cost_score,
  capabilities = EXCLUDED.capabilities, display = EXCLUDED.display, updated_at = now();

-- 5) PREMIUM: Gemini 3.5 Flash (GA, Vertex, EU multi-region 'eu').
--    GA (not -preview) => region:'eu' is honored, no global fallback.
INSERT INTO cfg_models (model_name, provider, model_type, tier, required_role, active,
                        quality_score, speed_score, cost_score, capabilities, display)
VALUES (
  'gemini-3.5-flash', 'vertex', 'llm', 'premium', 'user', true,
  8, 8, 5,
  '{"tools":true,"vision":true,"streaming":true,"reasoning":true,"region":"eu",
    "pricing":{"inputPerMillion":1.50,"outputPerMillion":9.00},
    "temperature":{"max":2.0,"min":0.0,"default":0.7,"presets":{"wild":1.3,"balanced":0.7,"creative":1.0}}}'::jsonb,
  '{"shortName":"Premium","badges":["premium","fast"],"simpleMode":{"order":6},
    "modelFamily":"gemini-3.5-flash",
    "description":"Gemini 3.5 Flash (GA, Vertex AI EU) - most capable model for complex creative work",
    "descriptions":{"de":"Stärkstes Modell - beste Ergebnisse für komplexe kreative Aufgaben (EU)",
                    "en":"Most capable model - best results for complex creative work (EU)"}}'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  provider = EXCLUDED.provider, model_type = EXCLUDED.model_type, tier = EXCLUDED.tier,
  required_role = EXCLUDED.required_role, active = EXCLUDED.active,
  quality_score = EXCLUDED.quality_score, speed_score = EXCLUDED.speed_score, cost_score = EXCLUDED.cost_score,
  capabilities = EXCLUDED.capabilities, display = EXCLUDED.display, updated_at = now();

COMMIT;
