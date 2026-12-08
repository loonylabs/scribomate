/**
 * Multi-Voice V2 — Core constants.
 *
 * Single source of truth for Gemini voices, language mapping, and model IDs.
 * Never hardcode these values elsewhere — always import from here.
 */

import type { Locale } from '@/lib/ai/schemas/types';

/**
 * Gemini TTS voice catalog (single-voice path). The 30 studio voices are Google's;
 * the `character` words are Google's official descriptors (verified 1:1 against the
 * Gemini API docs and the Vertex Voices API, 2026-11-02). Fenrir is not listed
 * (gender drift on 3.1, 2026-04-18).
 *
 * `gender` is classified BY EAR on Gemini 3.8 (2026-11-02), not copied from Google
 * (Google lists Rasalgethi male and Pulcherrima neutral — the two cases our earlier
 * catalog had as female). Voices that sounded neutral are not offered: a voice that
 * does not read clearly as male or female makes the picker (gender filter) and the
 * casting ambiguous.
 *
 * `retired: true` = no longer offered in the picker (`GEMINI_VOICE_NAMES`), but kept
 * here so a book or saved selection that already uses the voice keeps resolving (meta,
 * validation) and sounds the same — removing the key would silently switch its narrator.
 * Reasons: Zephyr slight British accent in German; Puck, Gacrux, Achird, Pulcherrima,
 * Vindemiatrix sound gender-neutral; Rasalgethi reads noticeably slower/longer (18.4 s vs
 * 12–16 s for the same text).
 */
export const GEMINI_VOICES = {
  // Female
  Kore:        { gender: 'female', character: 'Firm' },
  Leda:        { gender: 'female', character: 'Youthful' },
  Aoede:       { gender: 'female', character: 'Breezy' },
  Callirrhoe:  { gender: 'female', character: 'Easy-going' },
  Autonoe:     { gender: 'female', character: 'Bright' },
  Despina:     { gender: 'female', character: 'Smooth' },
  Erinome:     { gender: 'female', character: 'Clear' },
  Laomedeia:   { gender: 'female', character: 'Upbeat' },
  Achernar:    { gender: 'female', character: 'Soft' },
  Sulafat:     { gender: 'female', character: 'Warm' },
  // Male
  Charon:         { gender: 'male', character: 'Informative' },
  Orus:           { gender: 'male', character: 'Firm' },
  Enceladus:      { gender: 'male', character: 'Breathy' },
  Iapetus:        { gender: 'male', character: 'Clear' },
  Umbriel:        { gender: 'male', character: 'Easy-going' },
  Algenib:        { gender: 'male', character: 'Gravelly' },
  Algieba:        { gender: 'male', character: 'Smooth' },
  Schedar:        { gender: 'male', character: 'Even' },
  Zubenelgenubi:  { gender: 'male', character: 'Casual' },
  Sadachbia:      { gender: 'male', character: 'Lively' },
  Sadaltager:     { gender: 'male', character: 'Knowledgeable' },
  Alnilam:        { gender: 'male', character: 'Firm' },
  // Retired (not offered, still resolvable) — see the comment above.
  Zephyr:      { gender: 'female', character: 'Bright',      retired: true },
  Gacrux:      { gender: 'female', character: 'Mature',      retired: true },
  Pulcherrima: { gender: 'female', character: 'Forward',     retired: true },
  Vindemiatrix:{ gender: 'female', character: 'Gentle',      retired: true },
  Puck:        { gender: 'male',   character: 'Upbeat',      retired: true },
  Achird:      { gender: 'male',   character: 'Friendly',    retired: true },
  Rasalgethi:  { gender: 'male',   character: 'Informative', retired: true },
} as const;

export type GeminiVoice = keyof typeof GEMINI_VOICES;

/** Voices offered in the picker (retired ones excluded — they only keep resolving). */
export const GEMINI_VOICE_NAMES = (Object.keys(GEMINI_VOICES) as GeminiVoice[]).filter(
  (v) => !('retired' in GEMINI_VOICES[v]),
);

/**
 * Voices excluded from `pickUnusedVoice` (the deterministic fallback picker).
 *
 * Currently empty — Fenrir was removed from the catalog entirely (2026-04-18)
 * due to gender-drift in `gemini-3.1-flash-tts-preview`. Keep this set as an
 * extension point for future voices that might need fallback-exclusion
 * without being fully removed.
 */
export const UNSTABLE_FALLBACK_VOICES: ReadonlySet<GeminiVoice> = new Set<GeminiVoice>();

/**
 * Gemini 3.8 TTS models of the SINGLE-VOICE section audio path
 * (`ttsService.synthesize()`). Must equal the `cfg_models.model_name` rows (billing joins
 * on it). Multi-voice dialog moved to ElevenLabs v3 (see `DIALOG_TTS_MODEL`) on
 * 2026-05-31: Gemini accepts exactly 2 speakers per request (measured 2026-11-02,
 * 3 → INVALID_ARGUMENT), the cast has narrator + characters.
 *
 * Flash-Lite is what users narrate with (cheaper, decided 2026-11-02); Flash is admin-only
 * (`cfg_models.required_role`, enforced by `validateModelAccess`).
 */
export const GEMINI_TTS_FLASH_MODEL = 'gemini-3.8-flash-tts' as const;
export const GEMINI_TTS_LITE_MODEL = 'gemini-3.8-flash-lite-tts' as const;

/** The default single-voice model: the one normal users get. */
export const GEMINI_TTS_MODEL = GEMINI_TTS_LITE_MODEL;

/** All Gemini 3.8 single-voice models the wrapper routes to Vertex AI. */
export const GEMINI_TTS_MODELS: ReadonlySet<string> = new Set([GEMINI_TTS_FLASH_MODEL, GEMINI_TTS_LITE_MODEL]);

export function isGeminiTtsModel(modelName?: string): boolean {
  return !!modelName && GEMINI_TTS_MODELS.has(modelName);
}

/**
 * Vertex AI location for the single-voice path. Gemini 3.8 TTS is served from
 * the EU multi-region (Google model page: "ML processing: eu"), so processing
 * stays in the EU. Passed explicitly in the request instead of relying on
 * `VERTEX_AI_TTS_REGION` — the middleware default is `us-central1`, which would
 * silently move processing to the US if the env var were ever missing.
 */
export const GEMINI_TTS_REGION = 'eu' as const;

/**
 * Retired Gemini single-voice model names. Clients (stale PWA, saved
 * selections) may still send them; they are mapped to the default `GEMINI_TTS_MODEL`
 * instead of falling through to the Cloud TTS provider.
 */
export const RETIRED_GEMINI_TTS_MODELS: ReadonlySet<string> = new Set(['gemini-3.1-flash-tts-preview']);

/** Map a retired Gemini single-voice model name to the current one; anything else is unchanged. */
export function canonicalTtsModel(modelName: string): string {
  return RETIRED_GEMINI_TTS_MODELS.has(modelName) ? GEMINI_TTS_MODEL : modelName;
}

/**
 * Dialog TTS model identifier passed to the middleware for MULTI-VOICE
 * synthesis. ElevenLabs v3 (`/v1/text-to-dialogue`) — native multi-speaker,
 * inline audio tags, no per-segment style prompts. Admin-only, NON-EU
 * (see cfg_models row `elevenlabs/v3`). Must equal `cfg_models.model_name`
 * so `calculateTTSCost(DIALOG_TTS_MODEL, …)` resolves the correct pricing.
 */
export const DIALOG_TTS_MODEL = 'elevenlabs/v3' as const;

/**
 * Default TTS model + voice for the Single-Voice Section Audio path.
 * Used by `TTSSelectionContext` as the initial / fallback selection when
 * no per-locale or global voice has been chosen yet. Single-voice runs on
 * Gemini (EU-resident); the dialog path's ElevenLabs model is intentionally
 * NOT used here.
 */
export const DEFAULT_SINGLE_TTS_MODEL = GEMINI_TTS_MODEL;
export const DEFAULT_SINGLE_TTS_VOICE: GeminiVoice = 'Kore'; // was Zephyr (retired: slight British accent)

/**
 * Curated reference catalog of ElevenLabs v3 inline audio tags.
 *
 * Used as the UI badge palette and as worked examples in the dialog-parser
 * prompt. ElevenLabs v3 accepts a much wider, open-ended vocabulary of
 * contextually-appropriate auditory tags (emotional/delivery directions +
 * non-verbal sounds), so `InlineAudioTag` is intentionally an open `string`
 * — NOT a closed union. Tags must describe something AUDITORY only (no
 * `[grinning]`/`[pacing]`/`[music]`/SFX) and are placed inline at the natural
 * position (before or after the phrase), English bracket form.
 *
 * English-only — tags combine with text in any language.
 */
export const INLINE_AUDIO_TAGS = [
  // Emotional / delivery directions
  'happy', 'sad', 'excited', 'angry', 'annoyed', 'surprised', 'thoughtful',
  'curious', 'sarcastic', 'nervously', 'warmly', 'whispers', 'softly',
  'dramatically', 'reassuringly',
  // Non-verbal sounds
  'laughs', 'chuckles', 'giggles', 'sighs', 'exhales', 'clears throat',
  'gasps', 'short pause', 'long pause',
] as const;

/**
 * An inline audio tag. Open `string` (not a closed union) because ElevenLabs
 * v3 infers contextually-appropriate variants beyond the curated catalog above.
 */
export type InlineAudioTag = string;

/**
 * Maps Scribomate book language to Gemini languageCode.
 * Gemini 3.1 supports 70+ languages with auto-detect, but explicit is better.
 */
export const LANGUAGE_MAP: Record<Locale, string> = {
  de: 'de-DE',
  en: 'en-US',
};

/**
 * Credit action name for Dialog TTS usage tracking.
 * Middleware returns `billing.characters` which is billed 1:1.
 */
export const DIALOG_TTS_ACTION_NAME = 'dialog-tts-elevenlabs' as const;

/**
 * Credit action name for Single-Voice TTS (Section Audio Export) usage tracking.
 * Single-speaker Gemini via `synthesize()` (reserved for response payloads).
 */
export const SINGLE_VOICE_TTS_ACTION_NAME = 'single-tts-gemini-3.8' as const;

/**
 * Source marker recorded in `SectionTranslationTTS.source` for audio generated
 * via the Gemini single-voice path (Audio Export after 2026-04-18).
 * Pendant to the multi-voice marker `'dialog-v2'`. Legacy audio has no marker.
 * The value keeps its `-3.1` name on purpose: it is persisted in book data and
 * read by the audio-mastering profiles — it marks the pipeline generation, not
 * the model version.
 */
export const SINGLE_VOICE_SOURCE = 'single-v2-gemini-3.1' as const;

/**
 * Preview storage bucket in Supabase.
 * Same bucket used by existing TTSVoiceSelectorSimple.
 */
export const VOICE_PREVIEW_BUCKET = 'tts-voice-previews' as const;

/**
 * Hard constraints from the middleware (client-mirrored for preflight validation).
 * Conservative thresholds below the true Vertex AI limits.
 */
export const DIALOG_LIMITS = {
  MAX_SPEAKERS_PER_SEGMENT: 2,
  MAX_TEXT_BYTES_PER_SEGMENT: 3800,   // true limit 4000, conservative buffer
  MAX_PROMPT_BYTES_PER_SEGMENT: 3800,
  MAX_COMBINED_BYTES_PER_SEGMENT: 7600, // true limit 8000
} as const;

/**
 * Locales that have voice previews in the bucket. English is not planned (2026-11-02):
 * the picker plays the German sample rather than asking for a file that does not exist
 * (the voice is the same, the sentence is German — judgement, not measured for UX).
 */
export const PREVIEW_LOCALES: readonly Locale[] = ['de'];

export function previewLocaleFor(locale: Locale): Locale {
  return PREVIEW_LOCALES.includes(locale) ? locale : 'de';
}

/**
 * Deterministic voice preview key for storage lookup (neutral sample: plain demo
 * sentence, no style, no tags).
 *
 * Naming (Gemini 3.8, 2026-11-02): `{lang}-Gemini38-{Voice}.mp3` (Flash), `{lang}-Gemini38Lite-{Voice}.mp3` (Flash-Lite) — generated by
 * `scripts/generate-voice-previews-v2.ts`. The Gemini 3.1 samples (`…-Gemini31-…`,
 * `…-Chirp3-HD-…`) remain in the bucket but are no longer referenced.
 * The sample for the default children's-book narrator style is `stylePreviewKey()`
 * in voicePreviewKeys.ts.
 */
export function voicePreviewKey(
  voice: GeminiVoice,
  locale: Locale,
  model: string = GEMINI_TTS_MODEL,
): string {
  return `${LANGUAGE_MAP[previewLocaleFor(locale)]}-${previewModelTag(model)}-${voice}`;
}

/**
 * File-name tag of the model a preview was rendered with. Flash keeps the original
 * `Gemini38` files, Flash-Lite has its own `Gemini38Lite` set — the two sound different,
 * so a user must hear the model they will get.
 */
export function previewModelTag(model: string): 'Gemini38' | 'Gemini38Lite' {
  return model === GEMINI_TTS_FLASH_MODEL ? 'Gemini38' : 'Gemini38Lite';
}
