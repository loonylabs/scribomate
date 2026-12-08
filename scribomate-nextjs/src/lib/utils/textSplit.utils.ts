/**
 * Text Splitting Utilities
 *
 * Shared functions for splitting text into paragraphs and sentences.
 * Used by EPUB flow editor, image position editor, and PDF export.
 */

/**
 * Split text into paragraphs by double-newline boundaries.
 * Filters out empty/whitespace-only paragraphs.
 */
export function splitIntoParagraphs(text: string): string[] {
  return text.split(/\n\n+/).filter((p) => p.trim());
}

/**
 * Split a paragraph into sentences.
 * Handles sentence-ending punctuation (.!?) with optional trailing quotes.
 *
 * Originally from SectionTextWithSnapZones.tsx — extracted for reuse.
 */
export function splitIntoSentences(text: string): string[] {
  const sentenceRegex = /[^.!?]*[.!?]+["'\u201C\u201D\u2018\u2019)]*\s*/g;
  const sentences: string[] = [];
  let match;
  let lastEnd = 0;

  while ((match = sentenceRegex.exec(text)) !== null) {
    const s = match[0].trim();
    if (s.length > 0) {
      sentences.push(s);
      lastEnd = match.index + match[0].length;
    }
  }

  const remaining = text.slice(lastEnd).trim();
  if (remaining.length > 0) sentences.push(remaining);
  if (sentences.length === 0 && text.trim().length > 0) sentences.push(text.trim());

  return sentences;
}
