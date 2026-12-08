import { describe, test, expect } from 'vitest';
import { calculateReadingTime } from '@/lib/cms/reading-time';

describe('calculateReadingTime', () => {
  test('returns 0 for empty content', () => {
    expect(calculateReadingTime({ type: 'doc', content: [] })).toBe(0);
  });

  test('returns at least 1 for any non-empty content', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world.' }] }],
    };
    expect(calculateReadingTime(doc)).toBe(1);
  });

  test('counts words across nested nodes', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'one two three' }] },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'four five' }] },
              ],
            },
          ],
        },
      ],
    };
    expect(calculateReadingTime(doc)).toBe(1); // 5 words → 1 min minimum
  });

  test('rounds 400 words to 2 minutes', () => {
    const text = Array.from({ length: 400 }, () => 'word').join(' ');
    const doc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    };
    expect(calculateReadingTime(doc)).toBe(2);
  });
});
