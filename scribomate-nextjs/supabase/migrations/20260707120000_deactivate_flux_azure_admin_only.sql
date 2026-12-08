-- Retire the Azure FLUX image model from the user-facing offer.
--
-- flux-2-pro-azure (provider 'azure', model_type 't2image') was the only active
-- FLUX model and was offered to regular users. It is being pulled from the
-- offer. Following the cfg_models lifecycle rule the row is
-- NEVER deleted (would break bill_usage_view joins for historical usage) — it is
-- deactivated and gated behind the admin role, matching the other (bfl) FLUX
-- rows which are already admin-only + inactive.
--
-- The TTI default stays on the Gemini image model (TTI_DEFAULT_MODEL =
-- 'gemini-flash-image'); flux-2-pro-azure has no tier, so no tier slot is freed
-- and the partial UNIQUE(model_type, tier) WHERE active index is unaffected.
-- Re-enable = set active = true (and required_role as desired).

UPDATE cfg_models
SET active = false, required_role = 'admin', updated_at = now()
WHERE model_name = 'flux-2-pro-azure';
