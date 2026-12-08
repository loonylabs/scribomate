/**
 * Multi-Voice V2 — Word-boundary snapping for range resize.
 *
 * Used by the drag-to-resize feature in the voice editor: when the user drops
 * a drag-handle at a raw character offset, we snap that offset to the nearest
 * sane word boundary so the speaker change doesn't land in the middle of a
 * word. Punctuation (.,;:!?'"()–— etc.) stays attached to the preceding word —
 * standard convention for prose readers.
 *
 * Returns the input offset unchanged if no suitable boundary is within
 * `maxDistance` characters — the caller then falls back to the exact offset
 * (char-precise drop).
 */

// Word characters: letters (incl. German umlauts, any Unicode letter), digits,
// and the apostrophe / soft-hyphen inside words (e.g. "can't", "co-operate").
const WORD_CHAR_RE = /[\p{L}\p{N}'\u00AD]/u;

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR_RE.test(ch);
}

/**
 * End-of-word boundary: `text[pos-1]` is non-whitespace (word char OR
 * punctuation), `text[pos]` is whitespace or EOF. This folds trailing
 * punctuation into the preceding word — the boundary lands AFTER punctuation.
 *
 * Position 0 is NOT an end-of-word (no word before it). Position text.length
 * is an end-of-word iff the last char is non-whitespace.
 */
function isBoundary(text: string, pos: number): boolean {
  if (pos <= 0) return false;
  const prev = text[pos - 1];
  if (/\s/.test(prev)) return false;
  if (pos >= text.length) return true;
  const next = text[pos];
  return /\s/.test(next);
}

/**
 * Start-of-word boundary: `text[pos-1]` is whitespace or SOF, `text[pos]`
 * is non-whitespace. Used for the `left` direction (dragging the LEFT edge
 * of a range — snap to the start of the next word).
 *
 * Position text.length is NOT a start-of-word (no word after it). Position
 * 0 is a start-of-word iff the first char is non-whitespace.
 */
function isStartOfWordBoundary(text: string, pos: number): boolean {
  if (pos >= text.length) return false;
  const next = text[pos];
  if (/\s/.test(next)) return false;
  if (pos <= 0) return true;
  const prev = text[pos - 1];
  return /\s/.test(prev);
}

/**
 * Snap a character offset to the nearest word boundary.
 *
 * @param text      The full text being sliced into ranges.
 * @param offset    The raw drop offset (from mouse drag).
 * @param direction Which edge of a range is being resized. `'left'` snaps to
 *                  start-of-word boundaries (preferring word starts);
 *                  `'right'` snaps to end-of-word boundaries (preferring
 *                  word ends, with trailing punctuation).
 * @param maxDistance Maximum characters to scan outward before giving up.
 *                  Default 12 — about half a long German word.
 * @returns Snapped offset, or the input offset unchanged if no boundary
 *          was found within `maxDistance`.
 */
export function snapToWordBoundary(
  text: string,
  offset: number,
  direction: 'left' | 'right',
  maxDistance = 12,
): number {
  if (text.length === 0) return 0;
  const clamped = Math.max(0, Math.min(text.length, offset));

  const check = direction === 'left' ? isStartOfWordBoundary : isBoundary;

  // Already on a boundary? Keep it.
  if (check(text, clamped)) return clamped;

  // Scan outward symmetrically — prefer the closer boundary. Tie-break by
  // direction: for 'right', prefer moving left (shrink toward word end);
  // for 'left', prefer moving right (shrink toward word start).
  const preferForward = direction === 'left';
  for (let delta = 1; delta <= maxDistance; delta += 1) {
    const a = clamped - delta;
    const b = clamped + delta;
    if (preferForward) {
      if (b <= text.length && check(text, b)) return b;
      if (a >= 0 && check(text, a)) return a;
    } else {
      if (a >= 0 && check(text, a)) return a;
      if (b <= text.length && check(text, b)) return b;
    }
  }

  // No boundary found within maxDistance — caller falls back to char-exact.
  return clamped;
}

// ---------------------------------------------------------------------------
// Mobile word-expansion utilities
// ---------------------------------------------------------------------------

// Punctuation that is NOT annexed when expanding left (belongs to the word before)
const STRONG_PUNCT_LEFT = new Set(['.', '!', '?', ':', ';']);
// Punctuation that IS annexed when expanding right (goes with the word)
const ADJACENT_PUNCT_RIGHT = new Set(['.', ',', '!', '?', ':', ';']);

/**
 * Expand a selection's left boundary by one word to the left.
 * Skips whitespace, then skips any trailing strong punctuation on the
 * previous word (we don't steal the period that ends a sentence).
 * Returns the new startOffset, or the original if nothing was found.
 */
export function expandWordLeft(text: string, startOffset: number): number {
  let pos = startOffset - 1;
  // Skip whitespace
  while (pos >= 0 && /\s/.test(text[pos])) pos--;
  if (pos < 0) return 0;
  // Skip trailing strong punctuation — don't annex it
  while (pos >= 0 && STRONG_PUNCT_LEFT.has(text[pos])) pos--;
  if (pos < 0) return startOffset;
  // Grab everything up to the next whitespace or strong punctuation
  while (pos >= 0 && !/\s/.test(text[pos]) && !STRONG_PUNCT_LEFT.has(text[pos])) pos--;
  return pos + 1;
}

/**
 * Expand a selection's right boundary by one word to the right.
 * Skips whitespace, grabs word chars, then also annexes adjacent punctuation
 * (. , ! ? : ;) so the word boundary lands naturally after punctuation.
 * Returns the new endOffset, or the original if nothing was found.
 */
export function expandWordRight(text: string, endOffset: number): number {
  let pos = endOffset;
  // Skip whitespace
  while (pos < text.length && /\s/.test(text[pos])) pos++;
  if (pos >= text.length) return endOffset;
  // Grab word chars
  const wordStart = pos;
  while (pos < text.length && isWordChar(text[pos])) pos++;
  if (pos === wordStart) {
    // Non-word char at start (e.g. opening quote) — grab it too
    pos++;
  }
  // Annex adjacent punctuation
  while (pos < text.length && ADJACENT_PUNCT_RIGHT.has(text[pos])) pos++;
  return pos;
}

/**
 * Find all sentence start offsets in text.
 * A sentence starts after strong punctuation (. ! ? : or \n) + optional
 * whitespace, at the first non-whitespace character.
 * Always includes the first non-whitespace offset in the text.
 */
export function findSentenceStarts(text: string): number[] {
  const starts: number[] = [];
  // First sentence: first non-whitespace character
  let i = 0;
  while (i < text.length && /\s/.test(text[i])) i++;
  if (i < text.length) starts.push(i);

  // After strong punctuation + optional whitespace
  const re = /[.!?:\n]+\s*/g;
  let m: RegExpExecArray | null;
  // eslint-disable-next-line no-cond-assign
  while ((m = re.exec(text)) !== null) {
    const afterPunct = m.index + m[0].length;
    if (afterPunct < text.length && !starts.includes(afterPunct)) {
      starts.push(afterPunct);
    }
  }

  return starts.sort((a, b) => a - b);
}

/**
 * Given a sentence start offset, find the end of that sentence (the position
 * after the next strong punctuation: . ! ? : or end of line).
 * Used by mobile sentence-trigger buttons to produce the initial selection.
 */
export function selectToStrongPunct(text: string, startOffset: number): number {
  let pos = startOffset;
  while (pos < text.length && !/[.!?:\n]/.test(text[pos])) pos++;
  // Include the punctuation itself
  if (pos < text.length) pos++;
  return pos;
}

// Exported only for unit tests — not part of the public API.
export const __internal = { isWordChar, isBoundary, isStartOfWordBoundary };
