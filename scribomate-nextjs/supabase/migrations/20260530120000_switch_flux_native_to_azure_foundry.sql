-- ============================================================================
-- Switch FLUX from direct BFL to Azure Foundry (user-facing t2image)
-- ============================================================================
--
-- We move FLUX off the direct Black Forest Labs API (provider 'bfl', EU
-- endpoint) onto Microsoft Foundry (provider 'azure', @loonylabs/tti-middleware
-- >= 1.15.0 AzureFoundryProvider). Both keep data in the EU, but Foundry adds
-- the contractual guarantee that BFL-direct lacks without an enterprise deal:
-- a `DataZoneStandard` EU deployment (germanywestcentral) is covered by the
-- Microsoft Products and Services DPA (Art. 28).
--
--
-- Per the cfg_models lifecycle rule we NEVER delete cfg_models rows — the
-- three direct-BFL FLUX rows are deactivated (active=false), and a single new
-- Azure row is added. One model is enough for us.
--
-- Availability: user-facing (required_role='user'). It was briefly admin-only
-- for test/integration while EU residency + the Microsoft DPA were unconfirmed;
-- both are now verified (DataZoneStandard germanywestcentral + downloaded MS DPA),
-- so regular users may select it. gemini-2.5-flash-image keeps the highest
-- cost_score (cheapest) and therefore stays the default pick in the selector.
--
-- Routing: scribomate's ttiService maps middlewareModelId -> provider from the
-- middleware's own registry (service.listAllModels()), so middlewareModelId
-- MUST match the AzureFoundryProvider model id exactly: 'flux-2-pro-azure'.
-- No `regionRotation` (Azure has no Vertex-style regions; residency is the
-- deployment SKU) — omitting it also keeps getTTIRegionRotation() from ever
-- picking this row.
--
-- Pricing: Azure had not published FLUX.2 [pro] prices in the portal as of
-- 2026-05-30 ("Preise noch nicht verfügbar"). FLUX.2 is megapixel + reference
-- priced, so we keep the SAME structure the reference-aware pricing chain
-- expects (capabilities.pricing.perImage + perReferenceImage) and seed it with
-- the BFL FLUX.2 list price as a PLACEHOLDER. Verify + update once Azure
-- publishes. The reference-image surcharge flows automatically into
-- effectiveTTIPerImageDollars() (estimator, worker deduction, selector display).
--
-- Non-destructive, re-runnable (idempotent UPDATE + ON CONFLICT upsert).
-- ============================================================================

-- 1) Deactivate the direct-BFL FLUX rows (kept for historical bill_usage joins).
UPDATE cfg_models
SET active = false,
    tier = NULL,
    updated_at = now()
WHERE provider = 'bfl'
  AND model_type = 't2image';

-- 2) Insert the single Azure-Foundry FLUX.2 [pro] model (user-facing).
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
    'flux-2-pro-azure',
    'azure',
    't2image',
    9, 6, 6,
    true,
    'user',
    NULL,
    '{
      "middlewareModelId": "flux-2-pro-azure",
      "region": "eu",
      "pricing": { "currency": "USD", "perImage": 0.03, "perReferenceImage": 0.015 },
      "textToImage": true,
      "imageEditing": false,
      "characterConsistency": true,
      "maxImagesPerRequest": 1,
      "supportedAspectRatios": ["1:1", "16:9", "9:16", "4:3", "3:4"]
    }'::jsonb,
    '{
      "displayName": "FLUX.2 [pro] (Azure)",
      "modelFamily": "flux",
      "badges": ["eu", "datazone", "consistent"],
      "description": "Black Forest Labs FLUX.2 [pro] via Microsoft Foundry (Azure DataZoneStandard EU, germanywestcentral). Microsoft DPA. Text-to-image + multi-reference editing (up to 8 reference images)."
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
