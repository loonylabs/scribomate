-- ============================================================================
-- Black Forest Labs (FLUX) image models — admin-only
-- ============================================================================
--
-- Adds the three FLUX [pro] models from @loonylabs/tti-middleware 1.14.0/1.14.1
-- (provider `bfl`) to cfg_models as t2image rows. All are admin-only for now
-- (required_role='admin', tier=NULL) — regular users stay on the EU-resident
-- gemini-2.5-flash-image (standard tier).
--
-- Routing: scribomate's ttiService builds a model→provider map from the
-- middleware's own model registry (service.listAllModels()), so the
-- middlewareModelId here MUST match the BFL model ids exactly
-- (flux-1.1-pro / flux-kontext-pro / flux-2-pro). No `regionRotation` field —
-- BFL uses a single EU endpoint (api.eu.bfl.ai) with no Vertex-style regions;
-- omitting it also keeps getTTIRegionRotation() from ever picking a FLUX row.
--
-- Pricing (BFL list prices, https://bfl.ai/pricing, verified 2026-05-30):
--   flux-1.1-pro     $0.04 flat (FLUX.1, per image)
--   flux-kontext-pro $0.04 flat (FLUX.1, per image)
--   flux-2-pro       $0.03 (1st MP output) + $0.015 per reference image
--                    (FLUX.2 is megapixel + reference-image priced; all
--                    scribomate aspect ratios round to 1 MP, so output is
--                    always the "1st MP" price, and only references vary).
-- BFL returns no billing through the middleware, so credits are computed
-- from these fields: perImage + perReferenceImage × referenceImageCount.
-- The worker deduction uses the exact assembled reference count; the route
-- estimate gate uses a params-based floor (moment-derived refs aren't known
-- at gate time). See src/lib/tti/ttiQuota.ts effectiveTTIPerImageDollars().
--
-- cost_score is intentionally kept below gemini-2.5-flash-image (7) so the
-- non-FLUX EU model stays the default pick in the admin model selector
-- (useTTIModelSelection sorts highest cost_score first).
--
-- Reference-image support (Scribomate's character-consistency use case):
--   flux-1.1-pro     — none (text-to-image only)
--   flux-kontext-pro — 1 reference
--   flux-2-pro       — up to 8 references
--
-- Non-destructive, re-runnable (ON CONFLICT upsert).
-- ============================================================================

-- 1) Extend the provider CHECK constraint to allow 'bfl' (Black Forest Labs).
ALTER TABLE cfg_models DROP CONSTRAINT IF EXISTS cfg_models_provider_check;
ALTER TABLE cfg_models ADD CONSTRAINT cfg_models_provider_check CHECK (
  (provider)::text = ANY (ARRAY[
    'anthropic', 'google', 'openai', 'ollama', 'requesty', 'inceptron',
    'azure', 'bedrock', 'vertex', 'elevenlabs', 'playht', 'stability',
    'midjourney', 'replicate', 'edenai', 'fish-audio', 'inworld', 'gemini',
    'bfl'
  ]::text[])
);

-- 2) Insert the three FLUX [pro] models (admin-only).
INSERT INTO cfg_models (
  model_name,
  provider,
  model_type,
  quality_score,
  speed_score,
  cost_score,
  active,
  required_role,
  tier,
  capabilities,
  display
) VALUES
  (
    'flux-1.1-pro',
    'bfl',
    't2image',
    8, 7, 5,
    true,
    'admin',
    NULL,
    '{
      "middlewareModelId": "flux-1.1-pro",
      "region": "eu",
      "pricing": { "currency": "USD", "perImage": 0.04 },
      "textToImage": true,
      "imageEditing": false,
      "characterConsistency": false,
      "maxImagesPerRequest": 4,
      "supportedAspectRatios": ["1:1", "16:9", "9:16", "4:3", "3:4"]
    }'::jsonb,
    '{
      "displayName": "FLUX1.1 [pro]",
      "modelFamily": "flux",
      "badges": ["admin", "eu"],
      "description": "Black Forest Labs FLUX1.1 [pro] via EU endpoint (api.eu.bfl.ai). Fast text-to-image, no reference images."
    }'::jsonb
  ),
  (
    'flux-kontext-pro',
    'bfl',
    't2image',
    8, 6, 4,
    true,
    'admin',
    NULL,
    '{
      "middlewareModelId": "flux-kontext-pro",
      "region": "eu",
      "pricing": { "currency": "USD", "perImage": 0.04 },
      "textToImage": true,
      "imageEditing": false,
      "characterConsistency": true,
      "maxImagesPerRequest": 1,
      "supportedAspectRatios": ["1:1", "16:9", "9:16", "4:3", "3:4"]
    }'::jsonb,
    '{
      "displayName": "FLUX.1 Kontext [pro]",
      "modelFamily": "flux",
      "badges": ["admin", "eu", "consistent"],
      "description": "Black Forest Labs FLUX.1 Kontext [pro] via EU endpoint. In-context editing + character consistency (1 reference image)."
    }'::jsonb
  ),
  (
    'flux-2-pro',
    'bfl',
    't2image',
    9, 6, 6,
    true,
    'admin',
    NULL,
    '{
      "middlewareModelId": "flux-2-pro",
      "region": "eu",
      "pricing": { "currency": "USD", "perImage": 0.03, "perReferenceImage": 0.015 },
      "textToImage": true,
      "imageEditing": false,
      "characterConsistency": true,
      "maxImagesPerRequest": 1,
      "supportedAspectRatios": ["1:1", "16:9", "9:16", "4:3", "3:4"]
    }'::jsonb,
    '{
      "displayName": "FLUX.2 [pro]",
      "modelFamily": "flux",
      "badges": ["admin", "eu", "consistent"],
      "description": "Black Forest Labs FLUX.2 [pro] via EU endpoint. Text-to-image + multi-reference editing (up to 8 reference images)."
    }'::jsonb
  )
ON CONFLICT (model_name) DO UPDATE SET
  provider      = EXCLUDED.provider,
  model_type    = EXCLUDED.model_type,
  quality_score = EXCLUDED.quality_score,
  speed_score   = EXCLUDED.speed_score,
  cost_score    = EXCLUDED.cost_score,
  active        = EXCLUDED.active,
  required_role = EXCLUDED.required_role,
  tier          = EXCLUDED.tier,
  capabilities  = EXCLUDED.capabilities,
  display       = EXCLUDED.display,
  updated_at    = now();
