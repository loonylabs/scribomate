-- =============================================================================
-- Migration: Add required_role Field + Gemini 2.5 Pro
-- =============================================================================
-- Purpose:
-- 1. Add required_role column to cfg_models for role-based model visibility
-- 2. Set preview models (global, non-EU) to admin-only
-- 3. Add Gemini 2.5 Pro via Vertex AI (EU) for all users
--
-- Role hierarchy: 'user' < 'moderator' < 'admin'
-- A model is visible if user role >= required_role
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ADD required_role COLUMN TO cfg_models
-- -----------------------------------------------------------------------------
-- Default 'user' means visible to all authenticated users

ALTER TABLE "public"."cfg_models"
ADD COLUMN IF NOT EXISTS "required_role" VARCHAR(20) DEFAULT 'user';

-- Add CHECK constraint for valid roles
ALTER TABLE "public"."cfg_models"
ADD CONSTRAINT "cfg_models_required_role_check"
CHECK (required_role IN ('user', 'moderator', 'admin'));

-- Add index for efficient filtering
CREATE INDEX IF NOT EXISTS "idx_cfg_models_required_role"
ON "public"."cfg_models" (required_role)
WHERE active = true;

-- Add comment for documentation
COMMENT ON COLUMN "public"."cfg_models"."required_role" IS
  'Minimum role required to see/use this model: user (all), moderator, admin';

-- -----------------------------------------------------------------------------
-- 2. SET PREVIEW MODELS TO ADMIN-ONLY
-- -----------------------------------------------------------------------------
-- Preview models are global (no EU region) and should only be visible to admins
-- They remain in simpleMode so admins can use them normally

UPDATE "public"."cfg_models"
SET
  required_role = 'admin',
  updated_at = NOW()
WHERE model_name IN (
  'gemini-3-flash-preview',
  'gemini-3-pro-preview'
);

-- -----------------------------------------------------------------------------
-- 3. ADD GEMINI 2.5 PRO VIA VERTEX AI (EU)
-- -----------------------------------------------------------------------------
-- EU-hosted via europe-west1, available for all users
-- Pricing: $1.25 input / $10.00 output per million tokens

INSERT INTO "public"."cfg_models"
  ("model_name", "provider", "active", "description", "quality_score", "speed_score", "cost_score", "model_family", "model_type", "required_role", "properties", "capabilities", "created_at", "updated_at")
VALUES
  (
    'gemini-2.5-pro',
    'vertex',
    true,
    'Gemini 2.5 Pro via Vertex AI (EU) - Premium reasoning model',
    8,
    6,
    4,
    'gemini-2.5-pro',
    'llm',
    'user',
    '{"badges": ["premium", "analytical"], "reasoning": true, "simpleMode": {"order": 5}}',
    '{"region": "europe-west1", "tools": true, "vision": true, "pricing": {"inputPerMillion": 1.25, "outputPerMillion": 10.00}, "streaming": true, "temperature": {"max": 2.0, "min": 0.0, "default": 0.7, "presets": {"wild": 1.3, "balanced": 0.7, "creative": 1.0}}}',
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

-- -----------------------------------------------------------------------------
-- 4. UPDATE cfg_models_view TO INCLUDE required_role
-- -----------------------------------------------------------------------------
-- Must DROP and recreate view because adding a column changes column order
-- (PostgreSQL doesn't allow column reordering with CREATE OR REPLACE VIEW)

DROP VIEW IF EXISTS "public"."cfg_models_view";

CREATE VIEW "public"."cfg_models_view"
WITH (security_invoker = true)
AS SELECT
  model_name,
  provider,
  model_family,
  model_type,
  active,
  quality_score,
  speed_score,
  cost_score,
  required_role,
  capabilities,
  properties
FROM "public"."cfg_models"
WHERE active = true
ORDER BY provider, model_family, model_name;

-- Grant access to the view
GRANT SELECT ON "public"."cfg_models_view" TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- RESULT:
-- - All models have required_role (default: 'user')
-- - gemini-3-flash-preview, gemini-3-pro-preview: admin-only
-- - gemini-2.5-pro: available to all users (EU-hosted)
-- -----------------------------------------------------------------------------
