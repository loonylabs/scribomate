/**
 * Estimate reading time from Tiptap JSON content.
 *
 * Counts words across all text nodes and divides by an average reading speed
 * (200 wpm). Returns at least 1 minute for any non-empty content.
 *
 * @since Blog CMS
 */

import type { JSONContent } from '@tiptap/core';

const WORDS_PER_MINUTE = 200;

export function calculateReadingTime(content: JSONContent): number {
  const words = countWords(content);
  if (words === 0) return 0;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

function countWords(node: JSONContent): number {
  let count = 0;
  if (node.text) {
    count += node.text.trim().split(/\s+/).filter(Boolean).length;
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      count += countWords(child);
    }
  }
  return count;
}
