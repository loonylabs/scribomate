-- ============================================================================
-- Migration: Add Gemini TTS Flash Natural Model (no style prompt)
-- Version: 20260219140000
-- Date: 2026-02-19
--
-- Purpose:
-- Add a new Gemini TTS model without any style prompt.
-- Testing showed that the raw model output (no style instruction) produces
-- the most balanced, dynamic, and natural-sounding narration — especially
-- suited for children's books (ages 4-9) but usable for any genre.
--
-- Voices: 6 female (Achernar, Aoede, Kore, Leda, Sulafat, Zephyr) × 2 langs
-- No male voices in this variant (intentional curation).
-- ============================================================================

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
  capabilities,
  properties
) VALUES (
  'gemini/tts-flash-natural',
  'gemini-tts-flash',
  'gemini',
  'tts',
  'Gemini Flash TTS - Natural style. No style prompt — balanced, dynamic narration with natural variation. Best all-round option. Multilingual (auto-detect). Vertex AI auth.',
  9,   -- High quality (natural expressiveness)
  8,   -- Fast
  6,   -- Mid-range cost
  true,
  '{
    "voices": [
      {"id": "gemini-de-achernar-natural", "name": "Achernar", "gender": "female", "language": "de-DE", "adjective": "sanft", "adjectiveEn": "soft"},
      {"id": "gemini-de-aoede-natural", "name": "Aoede", "gender": "female", "language": "de-DE", "adjective": "melodisch", "adjectiveEn": "melodic"},
      {"id": "gemini-de-kore-natural", "name": "Kore", "gender": "female", "language": "de-DE", "adjective": "bestimmt", "adjectiveEn": "firm"},
      {"id": "gemini-de-leda-natural", "name": "Leda", "gender": "female", "language": "de-DE", "adjective": "jugendlich", "adjectiveEn": "youthful"},
      {"id": "gemini-de-sulafat-natural", "name": "Sulafat", "gender": "female", "language": "de-DE", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "gemini-de-zephyr-natural", "name": "Zephyr", "gender": "female", "language": "de-DE", "adjective": "hell", "adjectiveEn": "bright"},
      {"id": "gemini-en-achernar-natural", "name": "Achernar", "gender": "female", "language": "en-US", "adjective": "soft", "adjectiveEn": "soft"},
      {"id": "gemini-en-aoede-natural", "name": "Aoede", "gender": "female", "language": "en-US", "adjective": "melodic", "adjectiveEn": "melodic"},
      {"id": "gemini-en-kore-natural", "name": "Kore", "gender": "female", "language": "en-US", "adjective": "firm", "adjectiveEn": "firm"},
      {"id": "gemini-en-leda-natural", "name": "Leda", "gender": "female", "language": "en-US", "adjective": "youthful", "adjectiveEn": "youthful"},
      {"id": "gemini-en-sulafat-natural", "name": "Sulafat", "gender": "female", "language": "en-US", "adjective": "warm", "adjectiveEn": "warm"},
      {"id": "gemini-en-zephyr-natural", "name": "Zephyr", "gender": "female", "language": "en-US", "adjective": "bright", "adjectiveEn": "bright"}
    ],
    "languages": ["de-DE", "en-US"],
    "formats": ["mp3", "wav"],
    "defaultVoice": "gemini-de-aoede-natural",
    "pricing": {
      "perCharacter": 0.00002
    },
    "geminiModel": "gemini-2.5-flash-preview-tts"
  }'::jsonb,
  '{
    "badges": ["creative", "allround"],
    "displayName": "Gemini Natural",
    "tier": "high"
  }'::jsonb
)
ON CONFLICT (model_name) DO UPDATE SET
  capabilities = EXCLUDED.capabilities,
  properties = EXCLUDED.properties,
  description = EXCLUDED.description,
  quality_score = EXCLUDED.quality_score,
  speed_score = EXCLUDED.speed_score,
  cost_score = EXCLUDED.cost_score,
  active = EXCLUDED.active,
  updated_at = NOW();
