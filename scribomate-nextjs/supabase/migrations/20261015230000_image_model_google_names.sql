-- One name per image model: Google's model ID, everywhere a person reads it.
-- Decided 2026-10-15.
--
-- The tti-middleware has its own internal IDs ('gemini-flash-image' = Gemini
-- 2.5 Flash Image, 'gemini-flash-image-2' = Gemini 3.1 Flash Image). They had
-- leaked into two places:
--   * the cfg_models row of Gemini 3.1 Flash Image was named after the
--     middleware ID, while every other Gemini row carries Google's ID;
--   * image routes wrote the middleware ID into bill_usage_logs.model_name, so
--     bill_usage_view (LEFT JOIN cfg_models by name) lost model family and tier —
--     'gemini-flash-image' never matched any row.
-- The routes now record the cfg_models name (TTIModelPricingInfo.dbModelName,
-- guard tests/unit/tti/imageModelNameGuard.test.ts). This migration renames the
-- row and relabels the history so every image usage row joins its model again.
--
-- Rename instead of "deactivate + insert": a second row would keep the old
-- name alive for the history join. Renaming row and history in one transaction
-- keeps every join intact (cfg_models rows are never deleted; this one is
-- renamed together with everything that references it by name). Only labels
-- change — no cost or credit value is touched.
--
-- Production before this migration (read-only check, 2026-10-15):
--   bill_usage_logs  'gemini-flash-image-2' 46 rows, 'gemini-flash-image' 161 rows,
--   no row named 'gemini-3.1-flash-image' in cfg_models or bill_usage_logs.
-- Name references checked: no foreign key points at cfg_models; the only text
-- columns holding cfg model names are bill_usage_logs.model_name (images) and
-- sys_jobs_llm.model (LLMs, unaffected). Job metadata (sys_jobs_export) keeps the
-- old labels for past jobs; it is display-only and joins nothing.
--
-- Deploy order: any. Code before this migration records 'gemini-flash-image-2'
-- (which then no longer joins); code after it records 'gemini-3.1-flash-image'.
-- Deploy both in one go. A browser tab open across the deploy may still send
-- ttiModel 'gemini-flash-image-2' once — that request fails ("TTI model not
-- found") until the page is reloaded.

BEGIN;

-- 1. The rows take Google's model IDs. The middleware IDs stay where they
--    belong (capabilities.middlewareModelId). 'gemini-pro-image' (Gemini 3 Pro
--    Image, inactive, admin-only, 0 usage rows in production) follows the same
--    rule.
UPDATE cfg_models
SET model_name = 'gemini-3.1-flash-image'
WHERE model_name = 'gemini-flash-image-2';

UPDATE cfg_models
SET model_name = 'gemini-3-pro-image'
WHERE model_name = 'gemini-pro-image';

-- 2. Relabel the usage history so it joins its cfg_models rows.
UPDATE bill_usage_logs
SET model_name = 'gemini-3.1-flash-image'
WHERE model_name = 'gemini-flash-image-2';

UPDATE bill_usage_logs
SET model_name = 'gemini-2.5-flash-image'
WHERE model_name = 'gemini-flash-image';

-- 3. Fail loudly instead of leaving a half-applied state.
DO $$
DECLARE
  std record;
  leftover integer;
BEGIN
  SELECT model_name, capabilities INTO std
  FROM cfg_models
  WHERE model_type = 't2image' AND tier = 'standard' AND active = true;

  IF std.model_name IS DISTINCT FROM 'gemini-3.1-flash-image' THEN
    RAISE EXCEPTION 'standard image tier is %, expected gemini-3.1-flash-image', std.model_name;
  END IF;
  IF std.capabilities->>'middlewareModelId' IS DISTINCT FROM 'gemini-flash-image-2' THEN
    RAISE EXCEPTION 'middlewareModelId is %, expected gemini-flash-image-2', std.capabilities->>'middlewareModelId';
  END IF;

  SELECT count(*) INTO leftover FROM cfg_models
  WHERE model_name IN ('gemini-flash-image-2', 'gemini-flash-image', 'gemini-pro-image');
  IF leftover > 0 THEN
    RAISE EXCEPTION '% cfg_models row(s) still carry a middleware ID as name', leftover;
  END IF;

  SELECT count(*) INTO leftover FROM bill_usage_logs l
  WHERE l.operation_type = 'image_gen'
    AND NOT EXISTS (SELECT 1 FROM cfg_models c WHERE c.model_name = l.model_name);
  IF leftover > 0 THEN
    RAISE EXCEPTION '% image usage row(s) do not join a cfg_models row', leftover;
  END IF;
END $$;

COMMIT;
