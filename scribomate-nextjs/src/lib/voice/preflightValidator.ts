/**
 * Multi-Voice V2 — Pre-flight validator.
 *
 * Runs BEFORE any call to the TTS middleware's synthesizeDialog(). Checks the
 * same constraints the middleware enforces, so we never waste an API call
 * (and the associated credits).
 *
 * Server-only entry point today (called by `dialogTTS.service.ts`). The UI
 * receives `PreflightError[]` as 400-response and resolves the localized
 * strings via `formatPreflightErrors()` from `./preflightMessages.ts`.
 *
 * Pure function — no I/O, safe in browser and server.
 */

import { DIALOG_LIMITS } from './constants';
import type { VoiceAssignmentsV2 } from './types';

export type PreflightErrorCode =
  | 'TOO_MANY_SPEAKERS'
  | 'TEXT_TOO_LARGE'
  | 'PROMPT_TOO_LARGE'
  | 'COMBINED_TOO_LARGE'
  | 'EMPTY_SEGMENT'
  | 'UNKNOWN_SPEAKER'
  | 'EMPTY_TURN_TEXT'
  | 'EMPTY_STYLE_PROMPT';

/**
 * Structured context per error code. Consumers (UI, tests, logs) can
 * interpolate these into localized strings without parsing the message.
 *
 * R59: Validator no longer ships English `message` strings. Frontend
 * resolves `code` → localized template and interpolates `context`.
 */
export interface PreflightError {
  segmentIndex: number;
  turnIndex?: number;
  code: PreflightErrorCode;
  /**
   * Code-specific interpolation values. Keys depend on `code`:
   *   TOO_MANY_SPEAKERS  → { count, max }
   *   TEXT_TOO_LARGE     → { bytes, max }
   *   PROMPT_TOO_LARGE   → { bytes, max }
   *   COMBINED_TOO_LARGE → { bytes, max }
   *   UNKNOWN_SPEAKER    → { speaker }
   *   others             → {}
   */
  context?: Record<string, string | number>;
}

export interface PreflightResult {
  valid: boolean;
  errors: PreflightError[];
}

/**
 * UTF-8 byte length — important because Google Vertex AI limits are
 * byte-based, not character-based. German/Japanese/emoji are multi-byte.
 */
function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

/**
 * Validate a complete VoiceAssignmentsV2 against Gemini 3.1 Dialog constraints.
 *
 * @returns { valid, errors } — valid is true only when errors.length === 0.
 *
 * Collects ALL errors (not fail-fast), so the UI can display every issue
 * in one pass.
 */
export function validateAssignments(a: VoiceAssignmentsV2): PreflightResult {
  const errors: PreflightError[] = [];
  const knownSpeakers = new Set(a.speakers.map((s) => s.speaker));

  a.segments.forEach((seg, segmentIndex) => {
    // ElevenLabs v3 has NO per-segment style prompt — the EMPTY_STYLE_PROMPT /
    // PROMPT_TOO_LARGE / COMBINED_TOO_LARGE checks are intentionally dropped
    // (the codes stay in the union for backward-compat / localized strings).

    // Non-empty turns
    if (!seg.turns || seg.turns.length === 0) {
      errors.push({
        segmentIndex,
        code: 'EMPTY_SEGMENT',
      });
      return;
    }

    // Distinct-speaker constraint. rangesToAssignments keeps segments ≤2
    // speakers; ElevenLabs itself allows up to 10, so this is a soft bound.
    const distinctSpeakers = new Set(seg.turns.map((t) => t.speaker));
    if (distinctSpeakers.size > DIALOG_LIMITS.MAX_SPEAKERS_PER_SEGMENT) {
      errors.push({
        segmentIndex,
        code: 'TOO_MANY_SPEAKERS',
        context: { count: distinctSpeakers.size, max: DIALOG_LIMITS.MAX_SPEAKERS_PER_SEGMENT },
      });
    }

    // Per-turn validation
    seg.turns.forEach((turn, turnIndex) => {
      if (!knownSpeakers.has(turn.speaker)) {
        errors.push({
          segmentIndex,
          turnIndex,
          code: 'UNKNOWN_SPEAKER',
          context: { speaker: turn.speaker },
        });
      }
      if (!turn.text || turn.text.trim().length === 0) {
        errors.push({
          segmentIndex,
          turnIndex,
          code: 'EMPTY_TURN_TEXT',
        });
      }
    });

    // Text byte constraint. ElevenLabs chunks ≤2000 chars internally; this
    // stays a conservative per-segment sanity bound.
    const textBlock = seg.turns.map((t) => `${t.speaker}: ${t.text}`).join('\n');
    const textBytes = byteLength(textBlock);
    if (textBytes > DIALOG_LIMITS.MAX_TEXT_BYTES_PER_SEGMENT) {
      errors.push({
        segmentIndex,
        code: 'TEXT_TOO_LARGE',
        context: { bytes: textBytes, max: DIALOG_LIMITS.MAX_TEXT_BYTES_PER_SEGMENT },
      });
    }
  });

  return { valid: errors.length === 0, errors };
}

/**
 * Rough character count estimate for quota preview.
 * Sums turn texts plus style prompts (what the middleware bills).
 */
export function estimateBillableCharacters(a: VoiceAssignmentsV2): number {
  let total = 0;
  for (const seg of a.segments) {
    total += (seg.stylePrompt ?? '').length;
    for (const turn of seg.turns) {
      total += `${turn.speaker}: ${turn.text}`.length;
    }
  }
  return total;
}
