-- =============================================================================
-- Migration: Model Selector Admin Gating + Cost Badge Cleanup
-- =============================================================================
-- 1. Flash Lite → admin-only in model selector (still used server-side via hardcoded configs)
-- 2. Flash badge: allround → budget (displays as "Cheap" in new UX)
-- 3. Update descriptions for non-admin-visible models (Flash + Pro)
-- =============================================================================

-- 1. Flash Lite: admin-only in selector
UPDATE cfg_models
SET required_role = 'admin',
    updated_at = now()
WHERE model_name = 'gemini-3.1-flash-lite-preview'
  AND model_type = 'llm';

-- 2. Flash: swap first badge from 'allround' to 'budget'
--    Before: ["allround", "fast"]  →  After: ["budget", "fast"]
UPDATE cfg_models
SET properties = jsonb_set(properties, '{badges}', '["budget", "fast"]'::jsonb),
    updated_at = now()
WHERE model_name = 'gemini-3-flash-preview'
  AND model_type = 'llm';

-- 3. Update descriptions to be user-friendly (shown in model selector cards)
UPDATE cfg_models
SET description = 'Fast and balanced — excellent quality for most tasks',
    updated_at = now()
WHERE model_name = 'gemini-3-flash-preview'
  AND model_type = 'llm';

UPDATE cfg_models
SET description = 'Most capable model — best results for complex creative work',
    updated_at = now()
WHERE model_name = 'gemini-3.1-pro-preview'
  AND model_type = 'llm';
