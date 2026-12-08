-- Cleanup: remove capabilities.voices from inactive TTS models.
-- Voice catalog is owned by code (src/lib/voice/constants.ts GEMINI_VOICES).
-- Inactive legacy models (Chirp3-HD, Studio, Neural2, Standard, older Gemini
-- flavours, ElevenLabs/Deepgram/Inworld/FishAudio) keep their row for audit
-- and display of historic MP3 metadata, but no longer need the embedded
-- voice arrays.

UPDATE cfg_models
SET capabilities = capabilities - 'voices'
WHERE model_type = 'tts'
  AND (properties->>'inactive')::boolean IS TRUE
  AND capabilities ? 'voices';
