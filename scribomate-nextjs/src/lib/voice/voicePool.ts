/**
 * Multi-Voice — deterministic voice-pool resolver (R37), ElevenLabs catalog.
 *
 * Structural guarantee over prompt discipline: a character carrying
 * `gender='male'` / `gender='female'` is cast only from the matching ElevenLabs
 * voice pool. For `nonbinary` / `unknown` the picker falls back to the full
 * catalog and the LLM chooses on traits/description.
 *
 * Pools are derived from the ElevenLabs v3 catalog in `adminProviderVoices.ts`
 * (the single-voice Gemini catalog `GEMINI_VOICES` is NOT used here).
 *
 * @since character-data consolidation (entity-backed characters)
 */

import {
  ELEVENLABS_VOICE_IDS,
  ELEVENLABS_MALE_VOICE_IDS,
  ELEVENLABS_FEMALE_VOICE_IDS,
} from './adminProviderVoices';
import type { VoiceId } from './types';
import type { Gender } from '@/lib/api/schemas/entity.schemas';

/** All male ElevenLabs voices (derived from the catalog at module load). */
export const MALE_VOICES: readonly VoiceId[] = ELEVENLABS_MALE_VOICE_IDS;

/** All female ElevenLabs voices (derived from the catalog at module load). */
export const FEMALE_VOICES: readonly VoiceId[] = ELEVENLABS_FEMALE_VOICE_IDS;

/** Full catalog — fallback pool for `nonbinary` / `unknown` / undefined gender. */
export const ALL_VOICES: readonly VoiceId[] = ELEVENLABS_VOICE_IDS;

/**
 * Returns the voice pool a character's cast must be drawn from.
 *
 * - `male` → `MALE_VOICES` (strict)
 * - `female` → `FEMALE_VOICES` (strict)
 * - `nonbinary` | `unknown` | undefined → `ALL_VOICES` (LLM infers)
 *
 * The Cast-UseCase uses the pool to constrain the LLM prompt AND to validate
 * the returned voice assignment. Pool violations are auto-remapped to the
 * first unreserved voice of the correct pool (defense-in-depth).
 */
export function voicesForGender(gender: Gender | undefined): readonly VoiceId[] {
  if (gender === 'male') return MALE_VOICES;
  if (gender === 'female') return FEMALE_VOICES;
  return ALL_VOICES;
}

/**
 * Returns true when gender is strict enough to trigger pool-filtering in the
 * Cast-UseCase prompt. Kept separate from `voicesForGender` so the prompt
 * builder can decide whether to emit the `Allowed voices: …` hint.
 */
export function isStrictGender(gender: Gender | undefined): gender is 'male' | 'female' {
  return gender === 'male' || gender === 'female';
}
