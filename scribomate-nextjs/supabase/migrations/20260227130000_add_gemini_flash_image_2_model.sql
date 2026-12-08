-- =============================================================================
-- Migration: Add Gemini 3.1 Flash Image model (gemini-flash-image-2)
-- =============================================================================
--
-- Adds the new Gemini 3.1 Flash Image Preview model to cfg_models.
-- This is a mid-tier model between Flash v1 ($0.039) and Pro ($0.14).
--
-- Key features vs Flash v1:
-- - Improved text rendering (legible text in posters, diagrams)
-- - Enhanced character consistency (up to 5 characters + 14 objects)
-- - Resolution control via imageSize (1K/2K/4K) — not yet exposed in UI
-- - Extended aspect ratios (1:4, 4:1, 1:8, 8:1)
--
-- Pricing: $0.067/image at 1K default resolution (1120 output tokens)
-- Region: global endpoint only (preview model, same as gemini-pro-image)
-- Middleware model ID: gemini-flash-image-2 (@loonylabs/tti-middleware v1.7.0)
-- =============================================================================

INSERT INTO cfg_models (
  model_name,
  model_family,
  provider,
  model_type,
  description,
  quality_score,
  speed_score,
  cost_score,
  active,
  required_role,
  capabilities,
  properties
) VALUES (
  'gemini-flash-image-2',
  'gemini-3.1',
  'google',
  't2image',
  'Gemini 3.1 Flash Image — improved text rendering, enhanced character consistency (5 chars + 14 objects), resolution control',
  9,   -- high quality, improved text rendering over Flash v1
  8,   -- fast generation (Flash-class)
  5,   -- mid-tier: $0.067/image (Flash v1=7 at $0.039, Pro=3 at $0.14)
  true,
  'user',
  '{
    "middlewareModelId": "gemini-flash-image-2",
    "region": "global",
    "pricing": {
      "currency": "USD",
      "perImage": 0.067
    },
    "textToImage": true,
    "characterConsistency": true,
    "maxImagesPerRequest": 1,
    "supportedAspectRatios": ["1:1", "16:9", "9:16", "4:3", "3:4", "1:4", "4:1", "1:8", "8:1"]
  }'::jsonb,
  '{
    "tier": "enhanced",
    "badges": ["new", "text-rendering", "consistent"],
    "displayName": "Gemini 3.1 Flash"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  active = EXCLUDED.active,
  updated_at = now();
