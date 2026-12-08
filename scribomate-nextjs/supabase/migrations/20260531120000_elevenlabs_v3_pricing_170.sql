-- ============================================================================
-- ElevenLabs v3 cost-basis correction → $170/1M characters
-- ============================================================================
--
-- The original admin-TTS-providers migration (20260530110000) seeded
-- elevenlabs/v3 with a $300/1M ballpark (perCharacter 0.0003). The real
-- ElevenLabs Creator-tier spend is ~$165–182/1M (≈1 ElevenLabs credit per
-- character; their Creator/Pro plans), so the cost basis is pinned to
-- $170/1M = 0.00017 $/char.
--
-- Effect on OUR credit system: deduction = perCharacter × CREDITS_PER_DOLLAR
-- (100_000) = 17 credits/char. Drives both the dialog route's actual deduction
-- (calculateTTSCost) and the Multi-Voice "Audio generieren" estimate (which
-- reads cfg_models.capabilities.pricing.perCharacter dynamically).
--
-- ElevenLabs (their credits) vs OUR credits are distinct: their packages
-- (121k credits/$22, 600k/$99) define the $/char above; ours are 1000 = $0.01.
--
-- Non-destructive, re-runnable.
-- ============================================================================

UPDATE cfg_models
SET capabilities = jsonb_set(capabilities, '{pricing,perCharacter}', '0.00017'::jsonb),
    updated_at = now()
WHERE model_name = 'elevenlabs/v3';
