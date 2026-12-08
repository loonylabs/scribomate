-- ============================================================================
-- Admin-only TTS providers — Azure Dragon HD, Cartesia Sonic, ElevenLabs v3
-- ============================================================================
--
-- Adds three single-voice TTS models from @loonylabs/tts-middleware 0.16.0 to
-- cfg_models. All are admin-only (required_role='admin', tier=NULL) — regular
-- users stay on gemini-3.1-flash-tts-preview (premium tier), which currently
-- runs in the US (us-central1) — the model is not yet EU-available (404-verified
-- 2026-05-30), DPF-covered (Google LLC, Art. 45) + Google Cloud DPA.
-- Re-evaluate on EU GA.
-- Surfaced behind the admin-only provider tab in TTSVoiceSelectorV2.
--
-- Routing: scribomate's ttsWrapperService.resolveProvider() switches on the
-- model_name prefix (`azure/`, `cartesia/`, `elevenlabs/`). The voice catalog
-- lives in code (src/lib/voice/adminProviderVoices.ts, mirroring GEMINI_VOICES);
-- capabilities.providerOptions here is passed VERBATIM to the middleware's
-- per-provider providerOptions by the wrapper (generic passthrough).
--
-- EU residency:
--   azure/dragon-hd  — EU-resident (Azure Speech westeurope)            ✅
--   cartesia/sonic   — EU data residency by default + GDPR DPA          ✅
--   elevenlabs/v3    — NOT EU-resident below Enterprise tier            ⚠️
-- ElevenLabs is intentionally exposed for benchmark/admin use only because it
-- is non-EU. tier=NULL keeps all
-- three out of the user-facing default-model tier lookup.
--
-- Pricing (perCharacter, USD — rough list-price estimates; admin-only so
-- over-estimation is harmless for the credit gate):
--   azure/dragon-hd  ~$30/1M chars  → 0.00003
--   cartesia/sonic   ~$20/1M chars  → 0.00002
--   elevenlabs/v3    ~$300/1M chars → 0.0003  (Creator-tier ballpark)
--
-- Non-destructive, re-runnable (ON CONFLICT upsert).
-- ============================================================================

-- 1) Extend the provider CHECK constraint to allow 'cartesia'
--    (azure + elevenlabs were already permitted).
ALTER TABLE cfg_models DROP CONSTRAINT IF EXISTS cfg_models_provider_check;
ALTER TABLE cfg_models ADD CONSTRAINT cfg_models_provider_check CHECK (
  (provider)::text = ANY (ARRAY[
    'anthropic', 'google', 'openai', 'ollama', 'requesty', 'inceptron',
    'azure', 'bedrock', 'vertex', 'elevenlabs', 'playht', 'stability',
    'midjourney', 'replicate', 'edenai', 'fish-audio', 'inworld', 'gemini',
    'bfl', 'cartesia'
  ]::text[])
);

-- 2) Insert the three admin-only TTS models.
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
    'azure/dragon-hd',
    'azure',
    'tts',
    9, 7, 5,
    true,
    'admin',
    NULL,
    '{
      "formats": ["mp3", "wav"],
      "languages": ["de-DE", "en-US"],
      "pricing": { "currency": "USD", "perCharacter": 0.00003 },
      "providerOptions": { "temperature": 0.8 }
    }'::jsonb,
    '{
      "displayName": "Azure Dragon HD",
      "modelFamily": "azure-dragon-hd",
      "badges": ["admin", "eu"],
      "description": "Azure Speech Dragon HD (westeurope, EU-resident). LLM-based neural voices with strong dialog emphasis. Single-voice narration."
    }'::jsonb
  ),
  (
    'cartesia/sonic',
    'cartesia',
    'tts',
    8, 9, 5,
    true,
    'admin',
    NULL,
    '{
      "formats": ["mp3", "wav"],
      "languages": ["de", "en"],
      "pricing": { "currency": "USD", "perCharacter": 0.00002 },
      "providerOptions": { "model": "sonic-3.5", "sentencePauseMs": 300, "paragraphPauseMs": 700 }
    }'::jsonb,
    '{
      "displayName": "Cartesia Sonic",
      "modelFamily": "cartesia-sonic",
      "badges": ["admin", "eu"],
      "description": "Cartesia Sonic 3.5 (EU data residency by default, GDPR DPA). Low-latency, narration-tuned with sentence/paragraph pause control."
    }'::jsonb
  ),
  (
    'elevenlabs/v3',
    'elevenlabs',
    'tts',
    10, 6, 8,
    true,
    'admin',
    NULL,
    '{
      "formats": ["mp3"],
      "languages": ["de", "en", "multi"],
      "pricing": { "currency": "USD", "perCharacter": 0.0003 },
      "providerOptions": { "model_id": "eleven_v3" }
    }'::jsonb,
    '{
      "displayName": "ElevenLabs v3",
      "modelFamily": "elevenlabs-v3",
      "badges": ["admin", "non-eu"],
      "description": "ElevenLabs Eleven v3 — most expressive multilingual model. Benchmark/admin only — NO EU data residency below Enterprise tier."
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
