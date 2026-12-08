-- =============================================================================
-- Migration: Vertex AI Direct Integration
-- =============================================================================
-- Switch from Requesty-routed models to direct Vertex AI provider.
-- This keeps processing in the EU via Google Cloud.
--
-- Changes:
-- 1. Add new Vertex AI models with provider='vertex' and region in capabilities
-- 2. Deactivate all requesty/bedrock/coding routed models
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. INSERT NEW VERTEX AI MODELS (direct, not routed through Requesty)
-- -----------------------------------------------------------------------------
-- Note: model_name is the actual Gemini model name (no prefix)
-- Region is stored in capabilities.region for EU models
-- Preview models have no region (use global endpoint)

INSERT INTO "public"."cfg_models"
  ("model_name", "provider", "active", "description", "quality_score", "speed_score", "cost_score", "model_family", "model_type", "properties", "capabilities", "created_at", "updated_at")
VALUES
  -- EU Models (europe-west1)
  (
    'gemini-2.5-flash',
    'vertex',
    true,
    'Gemini 2.5 Flash via Vertex AI (EU)',
    5,
    9,
    7,
    'gemini-2.5-flash',
    'llm',
    '{"badges": ["allround", "fast"], "reasoning": true, "simpleMode": {"order": 2}}',
    '{"region": "europe-west1", "tools": true, "vision": true, "pricing": {"inputPerMillion": 0.30, "outputPerMillion": 2.50}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}}',
    NOW(),
    NOW()
  ),
  (
    'gemini-2.5-flash-lite',
    'vertex',
    true,
    'Gemini 2.5 Flash Lite via Vertex AI (EU) - Budget option',
    3,
    10,
    10,
    'gemini-2.5-flash-lite',
    'llm',
    '{"badges": ["super-budget", "fast"], "simpleMode": {"order": 1}}',
    '{"region": "europe-west1", "tools": true, "vision": true, "pricing": {"inputPerMillion": 0.10, "outputPerMillion": 0.40}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}}',
    NOW(),
    NOW()
  ),
  -- Global Models (Preview - no EU data residency)
  (
    'gemini-3-flash-preview',
    'vertex',
    true,
    'Gemini 3 Flash Preview via Vertex AI (Global) - Pro intelligence at Flash speed',
    6,
    9,
    6,
    'gemini-3-flash',
    'llm',
    '{"badges": ["allround", "fast"], "reasoning": true, "simpleMode": {"order": 3}}',
    '{"tools": true, "vision": true, "pricing": {"inputPerMillion": 0.50, "outputPerMillion": 3.00}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}}',
    NOW(),
    NOW()
  ),
  (
    'gemini-3-pro-preview',
    'vertex',
    true,
    'Gemini 3 Pro Preview via Vertex AI (Global) - Premium for agents & coding',
    10,
    5,
    2,
    'gemini-3-pro',
    'llm',
    '{"badges": ["premium", "analytical"], "reasoning": true, "simpleMode": {"order": 4}}',
    '{"tools": true, "vision": true, "pricing": {"inputPerMillion": 2.00, "outputPerMillion": 12.00}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}}',
    NOW(),
    NOW()
  )
ON CONFLICT (model_name) DO UPDATE SET
  provider = EXCLUDED.provider,
  active = EXCLUDED.active,
  description = EXCLUDED.description,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  model_family = EXCLUDED.model_family,
  properties = EXCLUDED.properties,
  capabilities = EXCLUDED.capabilities,
  updated_at = NOW();

-- -----------------------------------------------------------------------------
-- 2. DEACTIVATE OLD REQUESTY/BEDROCK/CODING ROUTED MODELS
-- -----------------------------------------------------------------------------
-- These models were routed through Requesty for EU compliance.
-- Now replaced by direct Vertex AI integration.

UPDATE "public"."cfg_models"
SET
  active = false,
  updated_at = NOW()
WHERE provider = 'requesty'
  AND model_type = 'llm';

-- Also deactivate direct Google/Anthropic models (not EU compliant)
UPDATE "public"."cfg_models"
SET
  active = false,
  updated_at = NOW()
WHERE provider IN ('google', 'anthropic')
  AND model_type = 'llm';

-- -----------------------------------------------------------------------------
-- RESULT: Only Vertex AI models (provider='vertex') remain active for LLMs
-- TTS models via EdenAI (provider='edenai') remain unaffected
-- -----------------------------------------------------------------------------
