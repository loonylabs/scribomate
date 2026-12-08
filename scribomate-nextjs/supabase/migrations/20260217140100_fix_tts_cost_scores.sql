-- ============================================================================
-- Migration: Fix TTS Model cost_scores for Consistency
-- Version: 20260217140100
-- Date: 2026-02-17
--
-- Purpose: Align cost_score values with actual perCharacter pricing.
-- cost_score is 1-10 where higher = cheaper. Used by CostBar UI component.
--
-- Pricing tiers (perCharacter USD):
--   $0.000004  → 10  (Standard - budget)
--   $0.000005  →  9  (Inworld Mini - very cheap)
--   $0.000010  →  8  (Inworld Max - cheap)
--   $0.000015  →  7  (Fish Audio, OpenAI TTS - mid-low)
--   $0.000016  →  7  (Neural2 - mid, unchanged)
--   $0.000020  →  6  (Gemini Flash - mid, unchanged)
--   $0.000030  →  5  (Chirp3, ElevenLabs - mid-high)
--   $0.000160  →  2  (Studio - premium, unchanged)
-- ============================================================================

-- Inworld Mini: 7 → 9 (second cheapest at $0.000005)
UPDATE cfg_models SET cost_score = 9, updated_at = NOW()
WHERE model_name = 'inworld/tts-1.5-mini' AND cost_score != 9;

-- Inworld Max: 5 → 8 (still cheap at $0.000010)
UPDATE cfg_models SET cost_score = 8, updated_at = NOW()
WHERE model_name = 'inworld/tts-1.5-max' AND cost_score != 8;

-- Fish Audio S1: 6 → 7 (same tier as Neural2 at $0.000015)
UPDATE cfg_models SET cost_score = 7, updated_at = NOW()
WHERE model_name = 'fish-audio/s1' AND cost_score != 7;

-- EdenAI OpenAI TTS: 6 → 7 (same tier as Neural2 at $0.000015)
UPDATE cfg_models SET cost_score = 7, updated_at = NOW()
WHERE model_name = 'edenai/openai-tts' AND cost_score != 7;

-- EdenAI ElevenLabs: 7 → 5 (expensive at $0.000030, was incorrectly rated cheap)
UPDATE cfg_models SET cost_score = 5, updated_at = NOW()
WHERE model_name = 'edenai/elevenlabs-tts' AND cost_score != 5;

-- Google Chirp3-HD: 6 → 5 (same price as ElevenLabs at $0.000030)
UPDATE cfg_models SET cost_score = 5, updated_at = NOW()
WHERE model_name = 'google/tts-chirp3' AND cost_score != 5;
