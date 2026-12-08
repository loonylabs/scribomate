/**
 * Admin-only TTS provider voice catalogs.
 *
 * Single source of truth (code, mirroring the GEMINI_VOICES convention) for the
 * ElevenLabs v3 voices exposed in the admin-only provider tab of the voice selector.
 * Gated via `cfg_models.required_role = 'admin'`; regular users never see them.
 * Azure Dragon HD and Cartesia Sonic were removed 2026-11-02 (their cfg_models rows are
 * deactivated, not deleted).
 *
 * The `modelName` of each provider MUST match the `cfg_models.model_name` of
 * the corresponding row (see migration 20260530_*_admin_tts_providers.sql). The
 * provider prefix (`elevenlabs/`) is what
 * `ttsWrapperService.resolveProvider()` switches on.
 *
 * Voice IDs are passed verbatim as `ttsVoice` to the synthesis pipeline:
 *  - ElevenLabs → voice ID
 *
 * EU residency note: ElevenLabs is NOT EU-resident below Enterprise tier — flagged via `euResident: false`, surfaced as a
 * warning badge in the selector and kept admin-only.
 */

export type AdminVoiceGender = 'female' | 'male' | 'neutral';
export type AdminVoiceLanguage = 'de' | 'en' | 'multi';

export interface AdminProviderVoice {
  /** Verbatim voice identifier passed as `ttsVoice`. */
  id: string;
  /** Human-readable display name. */
  name: string;
  gender: AdminVoiceGender;
  language: AdminVoiceLanguage;
  /** Short character/timbre note for the UI. */
  description?: string;
}

export interface AdminTTSProvider {
  /** Must equal `cfg_models.model_name`. */
  modelName: string;
  /** Provider tab label in the selector. */
  label: string;
  /** True = EU data residency guaranteed; false = warning badge. */
  euResident: boolean;
  voices: AdminProviderVoice[];
}

// ---------------------------------------------------------------------------
// ElevenLabs v3 (NOT EU-resident below Enterprise). Multilingual model — voices
// speak any language; `language: 'multi'`. These are our own designed
// voice-persona library (30 = Creator slot budget), generated via the Voice
// Design API — see scripts/voice-design/ + docs/TTS-VOICE-PERSONAS.md. The cast
// LLM picks a NAME; `description` (timbre + cross-use examples) drives matching.
// Axes: gender × age band (young / adult / old) × timbre. Temperament (cheeky,
// dreamy, …) is per-line inline tags, NOT a separate voice.
// ---------------------------------------------------------------------------

export const ELEVENLABS_VOICES: AdminProviderVoice[] = [
  // ── Young (kid/teen) ──────────────────────────────────────────────────────
  { id: '8af5uzf6OVEY4m46D2Iq', name: 'JU1 lebhaft (w)', gender: 'female', language: 'multi', description: 'high, light, bubbly youthful voice — lively/excitable young characters, eager critters' },
  { id: 'j6jr05keFIBdNsVXJkoI', name: 'JU1 lebhaft (m)', gender: 'male', language: 'multi', description: 'high, light, bubbly youthful voice — lively/excitable young characters, eager critters' },
  { id: 'NYRPRF4HXRf3pUf2As9a', name: 'JU2 sanft (w)', gender: 'female', language: 'multi', description: 'soft, breathy, shy youthful voice — gentle/timid young characters' },
  { id: '1y5jz3CjRTfwVIVuILOl', name: 'JU2 sanft (m)', gender: 'male', language: 'multi', description: 'soft, gentle young-adult tenor — gentle/timid young characters' },
  { id: 'dKNj2GNVYFREEQ0Sl1hk', name: 'JU3 frech (w)', gender: 'female', language: 'multi', description: 'bright with a raspy edge, cheeky youthful voice — sassy young characters' },
  { id: 'qiioqdejmAnODuatWXgv', name: 'JU3 frech (m)', gender: 'male', language: 'multi', description: 'bright with a raspy edge, cheeky youthful voice — sassy young characters' },

  // ── Adult ─────────────────────────────────────────────────────────────────
  { id: 'L1UMquuFaXsWxefZQ2tk', name: 'E1 warm (w)', gender: 'female', language: 'multi', description: 'round, warm, calm — warm caring adults, narrators, gentle mothers' },
  { id: 'M9Kk6nBfW12jfhCQMd6h', name: 'E1 warm (m)', gender: 'male', language: 'multi', description: 'round, warm baritone, calm — warm caring adults, narrators, gentle fathers' },
  { id: 'KQlu9Up7kC677RNoDeUt', name: 'E2 edel (w)', gender: 'female', language: 'multi', description: 'resonant, elegant, dignified — noble figures (unicorn/horse mare, heroine, royalty)' },
  { id: 'xCHTC5srbN77bcovA7Az', name: 'E2 edel (m)', gender: 'male', language: 'multi', description: 'resonant, noble, dignified — noble figures (unicorn/horse stallion, hero, royalty)' },
  { id: 'eZweJRMR5iiRQfwLPD9D', name: 'E3 markant (w)', gender: 'female', language: 'multi', description: 'strong, gravelly alto — tough/weathered adult figures' },
  { id: 'P7d4psdCrvoycO6PbF2I', name: 'E3 markant (m)', gender: 'male', language: 'multi', description: 'strong, gravelly, weathered — tough adult figures, warriors' },
  { id: 'ZAtpxNiWKxkFrBDbvvEt', name: 'E4 spritzig (w)', gender: 'female', language: 'multi', description: 'bright, light, fast, enthusiastic — upbeat extroverted adults' },
  { id: 'wtOJKiv4cTX76sM6aDhv', name: 'E4 spritzig (m)', gender: 'male', language: 'multi', description: 'bright, lively, fast, enthusiastic — upbeat extroverted adults' },

  // ── Old ───────────────────────────────────────────────────────────────────
  { id: '6rbMluYJV4358AMTu8VG', name: 'O1 weise (w)', gender: 'female', language: 'multi', description: 'deep, gravelly, slow, sage — wise elders, mentors, owls' },
  { id: 'FOcPZLJT61CnHlzaJ2IO', name: 'O1 weise (m)', gender: 'male', language: 'multi', description: 'deep, gravelly, slow, sage — wise elders, wizards, grandfathers' },
  { id: 'NXVO1iB85BidfPONCPlO', name: 'O2 liebevoll (w)', gender: 'female', language: 'multi', description: 'soft, frail-warm, tender, slow — loving grandmothers, gentle elders' },
  { id: 'C2CAuuUZKeUEG1HMLZCM', name: 'O2 liebevoll (m)', gender: 'male', language: 'multi', description: 'soft, frail-warm, tender, slow — loving grandfathers, gentle elders' },

  // ── Special (ageless, size/creature-driven) ───────────────────────────────
  { id: 'GpoJ8VjJ2mdv6FpuUGP1', name: 'S1 winzig (w)', gender: 'female', language: 'multi', description: 'very high, squeaky, fluttery — tiny critters (mouse, sprite), excitable little ones' },
  { id: 'DOvgGWfe3ICkLe7G6tKD', name: 'S1 winzig (m)', gender: 'male', language: 'multi', description: 'very high, squeaky, comical — tiny critters, excitable little ones' },

  // ── Disposition (own base timbre) ─────────────────────────────────────────
  { id: 'pMm75acixcxt19FBs9Pl', name: 'H1 hochnaesig jung (w)', gender: 'female', language: 'multi', description: 'affected, sniffy, sing-song youthful voice — vain/snooty young characters (bratty princess)' },
  { id: 'UBbZejkT14KsHf3NtIXs', name: 'H1 hochnaesig jung (m)', gender: 'male', language: 'multi', description: 'affected, sniffy youthful voice — vain/snooty young characters' },
  { id: 'ZHuTmvLL09FjW1YQr54F', name: 'H1 hochnaesig erw (w)', gender: 'female', language: 'multi', description: 'polished but affected, drawling, lofty — pompous noble ladies, vain adults' },
  { id: '0DytlbHfKl4Q1uEqfFaR', name: 'H1 hochnaesig erw (m)', gender: 'male', language: 'multi', description: 'grand, affected, drawling, pompous — vain nobles, braggarts' },
  { id: '4FInpBAnvrvcracnYL37', name: 'H2 vertraeumt jung (w)', gender: 'female', language: 'multi', description: 'soft, slow, trailing youthful voice — dreamy/absent-minded young daydreamers' },
  { id: 'XePvKlN1D3laDOm4eUzU', name: 'H2 vertraeumt jung (m)', gender: 'male', language: 'multi', description: 'soft, slow, trailing youthful voice — dreamy/absent-minded young daydreamers' },

  // ── Narrator (dedicated storyteller timbres) ──────────────────────────────
  { id: 'BuQkdzsinXOLUGcCA7r4', name: 'Narrator markant (m)', gender: 'male', language: 'multi', description: 'strong, gravelly male narrator/storyteller — also tough/weathered adult figures' },
  { id: 'g06wu8jXpJviM87qSpjb', name: 'Narrator warm (w)', gender: 'female', language: 'multi', description: 'warm, rich alto narrator/storyteller (40s) with a gravelly edge' },
  { id: 'hYTKvMlAZ9Ff2yuZNJWF', name: 'Narrator warm II (w)', gender: 'female', language: 'multi', description: 'warm, rich alto narrator/storyteller (40s, alt take) with a gravelly edge' },
  { id: 'zaWVppmszfZgBlsOhQ2k', name: 'Narrator warm jung (w)', gender: 'female', language: 'multi', description: 'warm, rich younger narrator/storyteller (late-20s/30s) with a husky edge' },
];

export const ADMIN_TTS_PROVIDERS: AdminTTSProvider[] = [
  { modelName: 'elevenlabs/v3', label: 'ElevenLabs v3', euResident: false, voices: ELEVENLABS_VOICES },
];

/** Flat lookup: voice id → provider model name (for reverse resolution in the selector). */
export const ADMIN_VOICE_TO_MODEL: Record<string, string> = Object.fromEntries(
  ADMIN_TTS_PROVIDERS.flatMap((p) => p.voices.map((v) => [v.id, p.modelName])),
);

/** Flat lookup: voice id → human-readable display name (admin-provider voices only). */
export const ADMIN_VOICE_TO_NAME: Record<string, string> = Object.fromEntries(
  ADMIN_TTS_PROVIDERS.flatMap((p) => p.voices.map((v) => [v.id, v.name])),
);

// ---------------------------------------------------------------------------
// ElevenLabs multi-voice casting catalog
//
// The Multi-Voice dialog pipeline (cast → parse → synthesize) draws its voices
// from ElevenLabs v3. These helpers expose the catalog as the casting pool —
// the Gemini `GEMINI_VOICES` catalog stays reserved for the single-voice path.
// ---------------------------------------------------------------------------

/** All ElevenLabs voice IDs (the multi-voice casting catalog). */
export const ELEVENLABS_VOICE_IDS: string[] = ELEVENLABS_VOICES.map((v) => v.id);

/** ElevenLabs voice IDs grouped by gender (cast gender-pool filter). */
export const ELEVENLABS_MALE_VOICE_IDS: string[] = ELEVENLABS_VOICES
  .filter((v) => v.gender === 'male')
  .map((v) => v.id);
export const ELEVENLABS_FEMALE_VOICE_IDS: string[] = ELEVENLABS_VOICES
  .filter((v) => v.gender === 'female')
  .map((v) => v.id);

/** Lookup: voice id → catalog entry (gender, name, description). */
export const ELEVENLABS_VOICE_BY_ID: Record<string, AdminProviderVoice> = Object.fromEntries(
  ELEVENLABS_VOICES.map((v) => [v.id, v]),
);

/**
 * Lookup: ElevenLabs voice NAME (lowercased) → voice id. The cast LLM picks a
 * friendly name (e.g. "Sarah"); the cast UseCase maps it to the opaque id.
 */
export const ELEVENLABS_NAME_TO_ID: Record<string, string> = Object.fromEntries(
  ELEVENLABS_VOICES.map((v) => [v.name.toLowerCase(), v.id]),
);

/** Default narrator voice id (warm storyteller) used when none is set yet. */
export const DEFAULT_NARRATOR_VOICE_ID = 'M9Kk6nBfW12jfhCQMd6h'; // E1 warm (m) — round warm baritone, narrator-suited

/**
 * Resolve a stored voice id to its display name.
 *
 * Gemini voice ids are bare names (`'Aoede'`) and pass through unchanged.
 * Admin-provider voice ids are opaque (Cartesia UUID, ElevenLabs hash) and are
 * mapped to their catalog name so UI buttons never surface a raw id.
 */
export function resolveVoiceDisplayName(voiceId: string): string {
  return ADMIN_VOICE_TO_NAME[voiceId] ?? voiceId;
}

/**
 * Preview-sample key for an ElevenLabs voice in the `tts-voice-previews` bucket.
 *
 * File: `de-DE-ElevenLabsV3-<voiceId>.mp3`, produced by
 * `scripts/voice-design/design-voices.ts --export` and uploaded via
 * `upload-previews-to-supabase.ts`. The ElevenLabs sister of `voicePreviewKey()`
 * (Gemini): the stable identifier is the opaque voice id, not a friendly name.
 * Only DE previews exist — the voices are multilingual but the demo is German.
 */
export function elevenLabsPreviewKey(voiceId: string): string {
  return `de-DE-ElevenLabsV3-${voiceId}`;
}

/** True when a preview sample exists for this voice (all catalog voices have one). */
export function hasElevenLabsPreview(voiceId: string): boolean {
  return !!ELEVENLABS_VOICE_BY_ID[voiceId];
}
