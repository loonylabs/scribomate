/**
 * Multi-Voice V2 — TypeScript type definitions.
 *
 * See docs/TTS-ARCHITECTURE.md for the overall TTS / multi-voice architecture.
 *
 * Style prompts are freetext (refactored after launch):
 * The previous preset-based `stylePreset: StylePresetId` was too generic to
 * match Gemini 3.1 Flash TTS's expectation of *scenic* style prompts like
 * "Lockeres, herzliches Wiedersehen zwischen zwei alten Freunden" ("a relaxed,
 * warm reunion between two old friends"). Prompts
 * are now freetext, generated per segment by the LLM parser and editable
 * directly by the user (with a Suggest button for a fresh LLM re-generation).
 */

import type { InlineAudioTag } from './constants';

/**
 * Provider-agnostic voice identifier persisted in voice configs + assignments.
 * Multi-voice (ElevenLabs) uses opaque voice IDs; legacy Gemini bare names are
 * still valid strings. Open `string` — not a closed catalog union.
 */
export type VoiceId = string;

// ---------------------------------------------------------------------------
// Voice config (stored in JSONB on cnt_books, cnt_series, cnt_worlds, cnt_entities)
// ---------------------------------------------------------------------------

/** One entry in cnt_books.voice_config.adhocSpeakers. */
export interface AdhocSpeakerEntry {
  name: string;
  voiceName: VoiceId;
  /**
   * Alternative names / nicknames / descriptors used for the same character
   * (e.g. ["Turbo", "der Frosch"] for canonical name "Turbosahne"). The dialog
   * parser matches these to the canonical name so the voice stays consistent
   * even when the prose uses variants.
   */
  aliases?: string[];
  /**
   * LLM-generated rationale for why this voice was picked. Displayed as a
   * tooltip in BookVoiceSettingsPanel so the user can sanity-check the
   * casting decision.
   */
  reasoning?: string;
  /**
   * 'cast'   — produced by the cast-book-characters UseCase. May be
   *            overwritten by a re-cast when `force=true`.
   * 'manual' — added or edited by the user via BookVoiceSettingsPanel.
   *            Always preserved by merge logic regardless of `force`.
   */
  source?: 'cast' | 'manual';
  /**
   * Marks the book's protagonist. Consumed by the dialog parser: in
   * first-person ("Ich …") sections the narrative prose is attributed to this
   * character rather than "Narrator", so the I-narrator and the protagonist's
   * dialog use a single voice. Set during casting from `CharacterDetail.isProtagonist`.
   */
  isProtagonist?: boolean;
}

/** JSONB shape on cnt_books.voice_config */
export interface BookVoiceConfig {
  narrator: { voiceName: VoiceId; languageCode?: string };
  adhocSpeakers: AdhocSpeakerEntry[];
  updatedAt: string;
}

/** JSONB shape on cnt_series.voice_config / cnt_worlds.voice_config */
export interface ContainerVoiceConfig {
  narratorDefault?: { voiceName: VoiceId };
  characterDefaults?: Array<{ entityName: string; voiceName: VoiceId }>;
  updatedAt: string;
}

/** JSONB shape on cnt_entities.voice_config */
export interface EntityVoiceConfig {
  voiceName: VoiceId;
  updatedAt: string;
  /**
   * Character voice phrase per book-language. Generated lazily by the
   * `extract-character-voice-phrase` UseCase before multi-voice parsing.
   * Format is a compact vocal-tonal noun phrase WITHOUT punctuation, e.g.
   * "kleine, neugierige Katze" / "small, curious cat". Composed at runtime
   * by `expandSegmentStyle` into the full TTS-ready prompt.
   */
  voicePhrase?: { de?: string; en?: string };
  /**
   * Cache key per locale: the entity.updated_at value at the moment the
   * phrase was generated. If entity.updated_at advances past this, the
   * phrase is considered stale and gets regenerated on next pre-step run.
   */
  voicePhraseGeneratedFrom?: { de?: string; en?: string };
}

// ---------------------------------------------------------------------------
// Voice assignments (stored in JSONB on cnt_book_sections.voice_assignments)
// ---------------------------------------------------------------------------

/**
 * Where the cascade resolver found the voice for a given speaker. Walks the
 * hierarchy: Book Narrator → Entity Config → Ad-hoc Registry → World Defaults
 * → Series Defaults → Deterministic Fallback.
 *
 * Lives in this file (not cascadeResolver.ts) so client-side components can
 * import it without pulling Supabase types into the browser bundle.
 */
export type VoiceResolutionSource =
  | 'narrator'
  | 'entity'
  | 'adhoc'
  | 'world'
  | 'series'
  | 'fallback';

export interface VoiceAssignmentSpeaker {
  speaker: string;
  voice: VoiceId;
  /**
   * Where the resolver found this voice. Set by the parse route from cascade
   * resolution; persisted in `voice_assignments` JSONB so the editor can show
   * provenance badges without a re-resolve. Optional for backward compatibility
   * with assignments saved before provenance was persisted.
   */
  source?: VoiceResolutionSource;
}

export interface VoiceAssignmentTurn {
  id: string;
  speaker: string;
  /**
   * Original turn text, VERBATIM from the section. Audio tags are NOT
   * included here — they live in `suggestedTags` and are prepended only
   * when the turn is serialized for the middleware request.
   *
   * This keeps the editor's offset math simple: `text.slice(startOffset,
   * endOffset) === turn.text` (pure substring relation, no tag noise).
   */
  text: string;
  /** Audio tags applied to this turn (rendered as badges in the UI). */
  suggestedTags?: InlineAudioTag[];
  /**
   * Enriched synthesis rendering for ElevenLabs v3: the verbatim text with
   * inline audio tags (and emphasis) added by the dialog parser. Kept separate
   * from `text` (which stays verbatim for offset anchoring); the synthesis path
   * prefers `ttsText`, falling back to `prependTagsToText(text, suggestedTags)`.
   */
  ttsText?: string;
  /** Character offsets in the section's selected_draft.content. */
  startOffset?: number;
  endOffset?: number;
  /** True for narrator turns auto-generated to fill unassigned gaps — not
   * explicitly created by the user. Skipped by assignmentsToRanges() so they
   * don't reappear in the editor after a save/reload cycle. */
  implicit?: boolean;
}

export interface VoiceAssignmentSegment {
  id: string;
  /**
   * Vestigial scenic style hint (legacy Gemini multi-voice). ElevenLabs v3 has
   * no per-segment style prompt — no longer written; kept optional only so
   * pre-migration assignments still type-check.
   */
  stylePrompt?: string;
  /** Optional. Range 0.0-2.0. Legacy Gemini field; unused by ElevenLabs. */
  temperature?: number;
  turns: VoiceAssignmentTurn[];
}

/**
 * V2 voice assignments shape.
 */
export interface VoiceAssignmentsV2 {
  version: 2;
  contentHash: string;
  updatedAt: string;
  /**
   * Section-level default style prompt. Applies to all segments that don't
   * override it. Most sections use exactly this one prompt for all segments
   * — overrides are rare (e.g. one paragraph whispered inside a calm scene).
   */
  stylePrompt?: string;
  speakers: VoiceAssignmentSpeaker[];
  segments: VoiceAssignmentSegment[];
  /** Storage URL of the last successful generation. */
  audioUrl?: string;
  generatedAt?: string;
}

// ---------------------------------------------------------------------------
// UI-only model — offset-based ranges mapped directly to the section text.
// Rendered in the text panel as colored highlights. Serialized to V2
// `segments[].turns[]` on save via `rangesToAssignments()`.
// ---------------------------------------------------------------------------

export interface VoiceRange {
  id: string;
  /** Inclusive character offset in section.selected_draft.content */
  startOffset: number;
  /** Exclusive character offset */
  endOffset: number;
  speaker: string;
  /**
   * When set, this range's segment gets its own stylePrompt instead of the
   * section-level default. Rare — used for special passages (whispered
   * secret, sudden shift in mood).
   */
  stylePromptOverride?: string;
  /** Audio tags applied to this range (shown as badges in the text). */
  tags?: InlineAudioTag[];
  /** Enriched synthesis text (inline v3 tags + emphasis); see VoiceAssignmentTurn.ttsText. */
  ttsText?: string;
  /** Internal: true for narrator ranges auto-generated to fill unassigned gaps.
   * Set by rangesToAssignments(), stripped by assignmentsToRanges() so they
   * never reappear as editor ranges after a save/reload cycle. */
  implicit?: boolean;
}
