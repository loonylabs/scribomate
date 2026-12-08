-- Fix: Chirp3-HD was incorrectly priced at $16/M chars (same as Neural2).
-- Actual Google Cloud pricing: Chirp3-HD = $30/M chars ($0.00003/char).
-- Reference: https://cloud.google.com/text-to-speech/pricing

UPDATE cfg_models
SET capabilities = jsonb_set(
  capabilities,
  '{pricing,perCharacter}',
  '0.00003'::jsonb
)
WHERE model_name = 'google/tts-chirp3';
