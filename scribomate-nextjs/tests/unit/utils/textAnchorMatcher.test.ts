/**
 * TextAnchorMatcher Unit Tests
 *
 * Tests for the text anchor matching utility used for
 * positioning moment images in PDF export.
 */

import { describe, it, expect } from 'vitest';
import {
  findAnchorPosition,
  findAllAnchorPositions,
  splitIntoSentences,
  levenshteinDistance,
  calculateSimilarity,
} from '@/lib/utils/textAnchorMatcher';
import type { AnchorPoint } from '@/shared/types/tti.moment.types';

describe('textAnchorMatcher', () => {
  // ============================================
  // splitIntoSentences Tests
  // ============================================

  describe('splitIntoSentences', () => {
    it('should split simple sentences by period', () => {
      const text = 'First sentence. Second sentence. Third sentence.';
      const sentences = splitIntoSentences(text);

      expect(sentences).toHaveLength(3);
      expect(sentences[0].text).toBe('First sentence.');
      expect(sentences[1].text).toBe('Second sentence.');
      expect(sentences[2].text).toBe('Third sentence.');
    });

    it('should handle different sentence endings (. ! ?)', () => {
      const text = 'A statement. An exclamation! A question?';
      const sentences = splitIntoSentences(text);

      expect(sentences).toHaveLength(3);
      expect(sentences[0].text).toBe('A statement.');
      expect(sentences[1].text).toBe('An exclamation!');
      expect(sentences[2].text).toBe('A question?');
    });

    it('should preserve sentence positions', () => {
      const text = 'Hello world. Goodbye world.';
      const sentences = splitIntoSentences(text);

      expect(sentences[0].startPosition).toBe(0);
      expect(sentences[0].endPosition).toBe(13); // "Hello world. "
      expect(sentences[1].startPosition).toBe(13);
    });

    it('should handle German sentences', () => {
      const text = 'Der Drache erwachte. Er öffnete seine goldenen Augen.';
      const sentences = splitIntoSentences(text);

      expect(sentences).toHaveLength(2);
      expect(sentences[0].text).toBe('Der Drache erwachte.');
      expect(sentences[1].text).toBe('Er öffnete seine goldenen Augen.');
    });

    it('should handle text without sentence endings', () => {
      const text = 'This is a fragment without punctuation';
      const sentences = splitIntoSentences(text);

      expect(sentences).toHaveLength(1);
      expect(sentences[0].text).toBe('This is a fragment without punctuation');
    });

    it('should handle empty text', () => {
      expect(splitIntoSentences('')).toHaveLength(0);
      expect(splitIntoSentences('   ')).toHaveLength(0);
    });

    it('should handle sentences with quotes', () => {
      const text = '"Hello," she said. "Goodbye!"';
      const sentences = splitIntoSentences(text);

      expect(sentences.length).toBeGreaterThanOrEqual(1);
      // The exact behavior may vary, but it should not crash
    });
  });

  // ============================================
  // levenshteinDistance Tests
  // ============================================

  describe('levenshteinDistance', () => {
    it('should return 0 for identical strings', () => {
      expect(levenshteinDistance('hello', 'hello')).toBe(0);
      expect(levenshteinDistance('Der Drache', 'Der Drache')).toBe(0);
    });

    it('should return string length for empty comparisons', () => {
      expect(levenshteinDistance('hello', '')).toBe(5);
      expect(levenshteinDistance('', 'world')).toBe(5);
    });

    it('should calculate correct distance for single character differences', () => {
      expect(levenshteinDistance('cat', 'hat')).toBe(1); // substitution
      expect(levenshteinDistance('cat', 'cats')).toBe(1); // insertion
      expect(levenshteinDistance('cats', 'cat')).toBe(1); // deletion
    });

    it('should be case-insensitive', () => {
      expect(levenshteinDistance('Hello', 'hello')).toBe(0);
      expect(levenshteinDistance('WORLD', 'world')).toBe(0);
    });

    it('should calculate correct distance for longer strings', () => {
      expect(levenshteinDistance('kitten', 'sitting')).toBe(3);
    });
  });

  // ============================================
  // calculateSimilarity Tests
  // ============================================

  describe('calculateSimilarity', () => {
    it('should return 1 for identical strings', () => {
      expect(calculateSimilarity('hello', 'hello')).toBe(1);
    });

    it('should return 0 for completely different strings of same length', () => {
      // "abc" vs "xyz" - 3 substitutions, length 3, similarity = 1 - 3/3 = 0
      expect(calculateSimilarity('abc', 'xyz')).toBe(0);
    });

    it('should return value between 0 and 1 for partial matches', () => {
      const similarity = calculateSimilarity('hello', 'hallo');
      expect(similarity).toBeGreaterThan(0);
      expect(similarity).toBeLessThan(1);
    });

    it('should handle empty strings', () => {
      expect(calculateSimilarity('', '')).toBe(1);
      expect(calculateSimilarity('hello', '')).toBe(0);
    });
  });

  // ============================================
  // findAnchorPosition Tests
  // ============================================

  describe('findAnchorPosition', () => {
    it('should find position using keyword matching', () => {
      const sectionContent =
        'The sun rose over the mountains. The dragon awakened in its cave. Birds sang in the trees.';

      const anchorContext: AnchorPoint = {
        keywords: ['dragon', 'awakened', 'cave'],
        approximateSentence: 'The dragon woke up in its cave.',
      };

      const result = findAnchorPosition(sectionContent, anchorContext);

      expect(result).not.toBeNull();
      expect(result!.strategy).toBe('keyword');
      expect(result!.matchedSentence).toContain('dragon');
      expect(result!.confidence).toBeGreaterThan(0);
    });

    it('should fall back to fuzzy matching when keywords are weak', () => {
      const sectionContent =
        'First sentence here. The magical castle appeared before them. Last sentence.';

      const anchorContext: AnchorPoint = {
        keywords: ['x', 'y'], // Too short, will be filtered
        approximateSentence: 'The magical castle appeared before them.',
      };

      const result = findAnchorPosition(sectionContent, anchorContext);

      expect(result).not.toBeNull();
      expect(result!.strategy).toBe('fuzzy');
      expect(result!.matchedSentence).toContain('castle');
    });

    it('should fall back to first sentence when no match found', () => {
      const sectionContent =
        'Opening sentence. Middle content. Closing remarks.';

      const anchorContext: AnchorPoint = {
        keywords: ['xyz', 'abc', 'completely'],
        approximateSentence: 'Something completely unrelated.',
      };

      const result = findAnchorPosition(sectionContent, anchorContext);

      expect(result).not.toBeNull();
      expect(result!.strategy).toBe('fallback');
      // Fallback returns end position of first sentence (for image placement after text)
      expect(result!.position).toBeGreaterThan(0);
    });

    it('should return null for empty content', () => {
      const anchorContext: AnchorPoint = {
        keywords: ['dragon', 'cave'],
        approximateSentence: 'The dragon in the cave.',
      };

      expect(findAnchorPosition('', anchorContext)).toBeNull();
      expect(findAnchorPosition('   ', anchorContext)).toBeNull();
    });

    it('should handle German text', () => {
      const sectionContent =
        'Der kleine Drache lebte in einer Höhle. Er hatte goldene Schuppen. Jeden Tag flog er über die Berge.';

      const anchorContext: AnchorPoint = {
        keywords: ['Drache', 'Höhle', 'lebte'],
        approximateSentence: 'Der kleine Drache lebte in einer Höhle.',
      };

      const result = findAnchorPosition(sectionContent, anchorContext);

      expect(result).not.toBeNull();
      // Position is at the END of the matched sentence (for image placement after text)
      expect(result!.position).toBeGreaterThan(0);
      expect(result!.matchedSentence).toContain('Drache');
    });

    it('should find correct position for mid-text matches', () => {
      const sectionContent =
        'Beginning of the story. The dragon breathed fire and lit up the night. The end.';

      const anchorContext: AnchorPoint = {
        keywords: ['dragon', 'breathed', 'fire', 'night'],
        approximateSentence: 'The dragon breathed fire.',
      };

      const result = findAnchorPosition(sectionContent, anchorContext);

      expect(result).not.toBeNull();
      expect(result!.position).toBeGreaterThan(0);
      expect(result!.matchedSentence).toContain('dragon');
    });

    it('should filter out short keywords', () => {
      const sectionContent = 'The big dragon is in the dark cave.';

      const anchorContext: AnchorPoint = {
        keywords: ['a', 'in', 'dragon'], // 'a' and 'in' should be filtered (< 3 chars)
        approximateSentence: 'The dragon is in the cave.',
      };

      const result = findAnchorPosition(sectionContent, anchorContext);

      expect(result).not.toBeNull();
      // Should match on 'dragon' keyword
    });
  });

  // ============================================
  // findAllAnchorPositions Tests
  // ============================================

  describe('findAllAnchorPositions', () => {
    it('should find positions for multiple moments using end anchors', () => {
      const sectionContent =
        'The hero entered the forest. A dragon appeared from the shadows. They became friends.';

      const moments = [
        {
          id: 'moment-1',
          anchorContext: {
            start: {
              keywords: ['hero', 'entered', 'forest'],
              approximateSentence: 'The hero entered the forest.',
            },
            end: {
              keywords: ['hero', 'entered', 'forest'],
              approximateSentence: 'The hero entered the forest.',
            },
          },
        },
        {
          id: 'moment-2',
          anchorContext: {
            start: {
              keywords: ['dragon', 'appeared', 'shadows'],
              approximateSentence: 'A dragon appeared from the shadows.',
            },
            end: {
              keywords: ['dragon', 'appeared', 'shadows'],
              approximateSentence: 'A dragon appeared from the shadows.',
            },
          },
        },
      ];

      const results = findAllAnchorPositions(sectionContent, moments);

      expect(results).toHaveLength(2);
      expect(results[0].id).toBeDefined();
      expect(results[0].result).not.toBeNull();
    });

    it('should sort results by position', () => {
      const sectionContent =
        'First event. Second event. Third event.';

      const moments = [
        {
          id: 'moment-3',
          anchorContext: {
            start: {
              keywords: ['third', 'event'],
              approximateSentence: 'Third event.',
            },
            end: {
              keywords: ['third', 'event'],
              approximateSentence: 'Third event.',
            },
          },
        },
        {
          id: 'moment-1',
          anchorContext: {
            start: {
              keywords: ['first', 'event'],
              approximateSentence: 'First event.',
            },
            end: {
              keywords: ['first', 'event'],
              approximateSentence: 'First event.',
            },
          },
        },
      ];

      const results = findAllAnchorPositions(sectionContent, moments);

      // Results should be sorted by position
      if (results[0].result && results[1].result) {
        expect(results[0].result.position).toBeLessThanOrEqual(
          results[1].result.position
        );
      }
    });

    it('should handle moments without anchorContext', () => {
      const sectionContent = 'Some content here.';

      const moments = [
        { id: 'moment-1' }, // No anchorContext
        {
          id: 'moment-2',
          anchorContext: {
            start: {
              keywords: ['some', 'content'],
              approximateSentence: 'Some content.',
            },
            end: {
              keywords: ['some', 'content'],
              approximateSentence: 'Some content.',
            },
          },
        },
      ];

      const results = findAllAnchorPositions(sectionContent, moments);

      expect(results).toHaveLength(2);
      // Moment without anchor should get fallback position 0
      const noAnchorResult = results.find((r) => r.id === 'moment-1');
      expect(noAnchorResult?.result?.position).toBe(0);
      expect(noAnchorResult?.result?.strategy).toBe('fallback');
    });

    it('should handle empty section content', () => {
      const moments = [
        {
          id: 'moment-1',
          anchorContext: {
            start: {
              keywords: ['dragon', 'cave', 'dark'],
              approximateSentence: 'The dragon.',
            },
            end: {
              keywords: ['dragon', 'cave', 'dark'],
              approximateSentence: 'The dragon.',
            },
          },
        },
      ];

      const results = findAllAnchorPositions('', moments);

      expect(results).toHaveLength(1);
      expect(results[0].result).toBeNull();
    });

    it('should handle empty moments array', () => {
      const results = findAllAnchorPositions('Some content.', []);
      expect(results).toHaveLength(0);
    });
  });

  // ============================================
  // Edge Cases
  // ============================================

  describe('Edge Cases', () => {
    it('should handle very long section content', () => {
      const longContent = 'Sentence. '.repeat(100);
      const anchorContext: AnchorPoint = {
        keywords: ['sentence'],
        approximateSentence: 'Sentence.',
      };

      const result = findAnchorPosition(longContent, anchorContext);

      expect(result).not.toBeNull();
      // Position is at the END of the first matched sentence
      expect(result!.position).toBeGreaterThan(0);
    });

    it('should handle special characters in content', () => {
      const content = "The knight's sword glowed. \"Amazing!\" she said.";
      const anchorContext: AnchorPoint = {
        keywords: ["knight's", 'sword', 'glowed'],
        approximateSentence: "The knight's sword glowed.",
      };

      const result = findAnchorPosition(content, anchorContext);

      expect(result).not.toBeNull();
    });

    it('should handle unicode characters', () => {
      const content = 'Die Königin lächelte. Der Zauberer sprach einen Zauberspruch.';
      const anchorContext: AnchorPoint = {
        keywords: ['Königin', 'lächelte'],
        approximateSentence: 'Die Königin lächelte.',
      };

      const result = findAnchorPosition(content, anchorContext);

      expect(result).not.toBeNull();
      expect(result!.matchedSentence).toContain('Königin');
    });

    it('should handle content with no sentence boundaries', () => {
      const content = 'Just a continuous text without any period or other punctuation';
      const anchorContext: AnchorPoint = {
        keywords: ['continuous', 'text', 'without'],
        approximateSentence: 'continuous text without punctuation',
      };

      const result = findAnchorPosition(content, anchorContext);

      expect(result).not.toBeNull();
      // Position is at the END of the matched text (entire content in this case)
      expect(result!.position).toBe(content.length);
    });

    it('should handle all keywords being too short', () => {
      const content = 'The cat sat on a mat.';
      const anchorContext: AnchorPoint = {
        keywords: ['a', 'on', 'at'], // All < 3 chars
        approximateSentence: 'The cat sat.',
      };

      const result = findAnchorPosition(content, anchorContext);

      expect(result).not.toBeNull();
      // Should fall through to fuzzy or fallback
      expect(['fuzzy', 'fallback']).toContain(result!.strategy);
    });
  });
});
