-- Migration: EU Model Enforcement Foundation
-- Fixes provider consistency, role requirements, and adds TTV models
--
-- Context: Multiple compliance and security issues in cfg_models:
-- 1. Gemini TTS models have provider='gemini' but use Vertex AI API → fix to 'vertex'
-- 2. Two Imagen TTI models have provider='google' but use Vertex AI predict API → fix to 'vertex'
-- 3. Preview LLM models are admin-only but should be available to all users
-- 4. Veo TTV models are missing entirely

-- ============================================================================
-- 1. Fix provider values for Vertex AI consistency
-- ============================================================================

-- Gemini TTS models: gemini → vertex (these use Vertex AI generateContent API)
UPDATE cfg_models
SET provider = 'vertex'
WHERE provider = 'gemini' AND model_type = 'tts';

-- Imagen TTI models: google → vertex (these use Vertex AI predict API)
UPDATE cfg_models
SET provider = 'vertex'
WHERE model_name IN ('gemini-flash-image-2', 'gemini-pro-image')
  AND model_type = 't2image'
  AND provider = 'google';

-- ============================================================================
-- 2. Preview LLM models: admin → user
-- ============================================================================
-- Vertex AI DPA covers global endpoints, so preview models are safe for all users

UPDATE cfg_models
SET required_role = 'user'
WHERE model_name IN ('gemini-3-flash-preview', 'gemini-3-pro-preview', 'gemini-3.1-pro-preview')
  AND model_type = 'llm'
  AND required_role = 'admin';

-- ============================================================================
-- 3. Add TTV (Veo) models
-- ============================================================================
-- Veo is only available in us-central1
-- DPA covers US endpoints under Google Vertex AI enterprise agreement

-- Extend model_type check constraint to include 'ttv'
ALTER TABLE cfg_models DROP CONSTRAINT IF EXISTS chk_model_type;
ALTER TABLE cfg_models ADD CONSTRAINT chk_model_type CHECK (
  model_type IN ('llm', 'tts', 't2image', 'stt', 'embedding', 'i2image', 'ttv')
);

INSERT INTO cfg_models (model_name, model_type, provider, required_role, active, quality_score, speed_score, cost_score, capabilities)
VALUES
  ('veo-3.0-fast-generate-001', 'ttv', 'vertex', 'user', true, 7, 8, 7,
   '{"description": "Veo 3.0 Fast — quick video generation", "regionRotation": {"regions": ["us-central1"], "fallback": "us-central1", "alwaysTryFallback": false}}'::jsonb),
  ('veo-3.0-generate-001', 'ttv', 'vertex', 'user', true, 9, 5, 5,
   '{"description": "Veo 3.0 — high quality video generation", "regionRotation": {"regions": ["us-central1"], "fallback": "us-central1", "alwaysTryFallback": false}}'::jsonb),
  ('veo-3.1-fast-generate-001', 'ttv', 'vertex', 'user', true, 8, 8, 6,
   '{"description": "Veo 3.1 Fast — latest fast video generation", "regionRotation": {"regions": ["us-central1"], "fallback": "us-central1", "alwaysTryFallback": false}}'::jsonb),
  ('veo-3.1-generate-001', 'ttv', 'vertex', 'user', true, 10, 5, 4,
   '{"description": "Veo 3.1 — latest high quality video generation", "regionRotation": {"regions": ["us-central1"], "fallback": "us-central1", "alwaysTryFallback": false}}'::jsonb),
  ('veo-2.0-generate-001', 'ttv', 'vertex', 'user', false, 6, 6, 8,
   '{"description": "Veo 2.0 — legacy video generation", "regionRotation": {"regions": ["us-central1"], "fallback": "us-central1", "alwaysTryFallback": false}}'::jsonb)
ON CONFLICT (model_name) DO NOTHING;

-- ============================================================================
-- 4. Gemini TTS regionRotation for pattern consistency
-- ============================================================================
-- Currently only us-central1 available for Gemini TTS Preview.
-- Adding regionRotation for consistency with LLM/TTI patterns.

UPDATE cfg_models
SET capabilities = capabilities || '{"regionRotation": {"regions": ["us-central1"], "fallback": "us-central1", "alwaysTryFallback": false}}'::jsonb
WHERE model_name LIKE 'gemini/tts-flash-%'
  AND model_type = 'tts'
  AND NOT (capabilities ? 'regionRotation');
