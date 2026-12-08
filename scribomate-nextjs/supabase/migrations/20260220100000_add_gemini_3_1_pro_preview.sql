-- =============================================================================
-- Migration: Add Gemini 3.1 Pro Preview Model
-- =============================================================================
-- Adds gemini-3.1-pro-preview to cfg_models, analogous to gemini-3-pro-preview.
-- Same pricing ($2/$12 per million tokens), same capabilities.
-- Admin-only preview model (global endpoint, no EU region rotation).
-- =============================================================================

INSERT INTO "public"."cfg_models"
  ("model_name", "provider", "active", "description", "quality_score", "speed_score", "cost_score", "model_family", "model_type", "required_role", "properties", "capabilities", "created_at", "updated_at")
VALUES
  (
    'gemini-3.1-pro-preview',
    'vertex',
    true,
    'Gemini 3.1 Pro Preview - Latest premium reasoning model with improved intelligence',
    9,
    6,
    4,
    'gemini-3.1-pro',
    'llm',
    'admin',
    '{"badges": ["premium", "analytical"], "reasoning": true, "simpleMode": {"order": 6}}',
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
  required_role = EXCLUDED.required_role,
  properties = EXCLUDED.properties,
  capabilities = EXCLUDED.capabilities,
  updated_at = NOW();
