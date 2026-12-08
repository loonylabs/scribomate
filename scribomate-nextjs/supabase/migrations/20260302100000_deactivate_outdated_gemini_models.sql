-- Deactivate outdated Gemini models that have been superseded by newer versions
-- at similar price points:
--   gemini-2.5-flash     → replaced by gemini-3-flash-preview
--   gemini-2.5-pro       → replaced by gemini-3.1-pro-preview
--   gemini-3-pro-preview → replaced by gemini-3.1-pro-preview

-- 1) Deactivate the 3 outdated models
UPDATE cfg_models
SET active = false, updated_at = now()
WHERE model_name IN (
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-3-pro-preview'
);

-- 2) Make the replacement models available to regular users (were admin-only)
UPDATE cfg_models
SET required_role = 'user', updated_at = now()
WHERE model_name IN (
  'gemini-3-flash-preview',
  'gemini-3.1-pro-preview'
);
