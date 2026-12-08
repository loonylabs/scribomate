/**
 * IllustrationDataProviderFactory Unit Tests
 *
 * Tests the factory function and mode detection.
 *
 * After the Story Spark Reimagined refactor:
 * - `StorySparkDataProvider` no longer exists.
 * - The `spark` creation mode is routed to `WhiteboardDataProvider`
 *   (Spark books share the Whiteboard pipeline + data shape).
 * - Inference from a top-level `concept` returns `whiteboard-story`.
 */

import { describe, it, expect, vi } from 'vitest';

// Mock illustration config
vi.mock('@/lib/config/illustration', () => ({
  getAvailableStyleTags: vi.fn(() => ['digital-art', 'detailed']),
}));

// Mock api.client
vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

// Mock logger
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import {
  createIllustrationDataProvider,
  detectBookCreationMode,
  canCreateProvider,
} from '@/lib/illustration/providers/IllustrationDataProviderFactory';
import { WhiteboardDataProvider } from '@/lib/illustration/providers/WhiteboardDataProvider';
import { BookCreatorDataProvider } from '@/lib/illustration/providers/BookCreatorDataProvider';
import type { ProviderBookData } from '@/lib/illustration/providers/types';

describe('IllustrationDataProviderFactory', () => {
  describe('detectBookCreationMode', () => {
    it('should return explicit creationMode if present', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'book-creator',
        },
      };

      expect(detectBookCreationMode(bookData)).toBe('book-creator');
    });

    it('should return mira when explicit creationMode is mira', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'mira',
        },
      };

      expect(detectBookCreationMode(bookData)).toBe('mira');
    });

    it('should infer whiteboard-story from top-level concept (legacy data shape)', () => {
      const bookData: ProviderBookData = {
        concept: {
          title: 'Test Story',
          premise: 'A test premise.',
        },
      };

      expect(detectBookCreationMode(bookData)).toBe('whiteboard-story');
    });

    it('should infer whiteboard-story from whiteboardStoryConfig', () => {
      const bookData: ProviderBookData = {
        book: {
          whiteboardStoryConfig: {
            concept: {
              title: 'Test',
              premise: 'A premise.',
            },
          },
        },
      };

      expect(detectBookCreationMode(bookData)).toBe('whiteboard-story');
    });

    it('should infer book-creator from genre/plot', () => {
      const bookData: ProviderBookData = {
        book: {
          genre: {
            name: 'Fantasy',
            description: 'A fantasy story.',
          },
        },
      };

      expect(detectBookCreationMode(bookData)).toBe('book-creator');
    });

    it('should throw if mode cannot be determined', () => {
      const bookData: ProviderBookData = {
        book: {},
      };

      expect(() => detectBookCreationMode(bookData)).toThrow('Cannot determine book creation mode');
    });

    it('should prefer explicit mode over inference', () => {
      const bookData: ProviderBookData = {
        concept: {
          title: 'Story',
          premise: 'Premise',
        },
        book: {
          creationMode: 'whiteboard-story',
          whiteboardStoryConfig: {
            concept: {
              title: 'WB Story',
              premise: 'WB Premise',
            },
          },
        },
      };

      // Explicit mode should win
      expect(detectBookCreationMode(bookData)).toBe('whiteboard-story');
    });
  });

  describe('createIllustrationDataProvider', () => {
    it('should create WhiteboardDataProvider for mira mode (Mira Cards fall-through)', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'mira',
          whiteboardStoryConfig: {
            concept: {
              title: 'Mira Story',
              premise: 'A Mira Cards adventure.',
            },
          },
        },
      };

      const provider = createIllustrationDataProvider('book-1', bookData, 'de');

      // Mira Cards and Whiteboard share the same provider.
      expect(provider).toBeInstanceOf(WhiteboardDataProvider);
    });

    it('should create WhiteboardDataProvider for whiteboard-story mode', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'whiteboard-story',
          whiteboardStoryConfig: {
            concept: {
              title: 'Space Story',
              premise: 'An astronaut adventure.',
            },
          },
        },
      };

      const provider = createIllustrationDataProvider('book-2', bookData, 'en');

      expect(provider).toBeInstanceOf(WhiteboardDataProvider);
      expect(provider.mode).toBe('whiteboard-story');
    });

    it('should create BookCreatorDataProvider for book-creator mode', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'book-creator',
          genre: {
            name: 'Fantasy',
            description: 'A magical world.',
          },
        },
      };

      const provider = createIllustrationDataProvider('book-3', bookData, 'de');

      expect(provider).toBeInstanceOf(BookCreatorDataProvider);
      expect(provider.mode).toBe('book-creator');
    });

    it('should throw if provider cannot be created', () => {
      const bookData: ProviderBookData = {};

      expect(() => createIllustrationDataProvider('book-x', bookData, 'de')).toThrow();
    });
  });

  describe('canCreateProvider', () => {
    it('should return true for valid whiteboard-story data (top-level concept)', () => {
      const bookData: ProviderBookData = {
        concept: {
          title: 'Story',
          premise: 'Premise',
        },
      };

      expect(canCreateProvider(bookData)).toBe(true);
    });

    it('should return true for valid whiteboard data', () => {
      const bookData: ProviderBookData = {
        book: {
          whiteboardStoryConfig: {
            concept: {
              title: 'Story',
              premise: 'Premise',
            },
          },
        },
      };

      expect(canCreateProvider(bookData)).toBe(true);
    });

    it('should return true for valid book-creator data', () => {
      const bookData: ProviderBookData = {
        book: {
          genre: {
            name: 'Fantasy',
            description: 'A fantasy story.',
          },
        },
      };

      expect(canCreateProvider(bookData)).toBe(true);
    });

    it('should return false for null', () => {
      expect(canCreateProvider(null)).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(canCreateProvider(undefined)).toBe(false);
    });

    it('should return false for empty book data', () => {
      const bookData: ProviderBookData = {
        book: {},
      };

      expect(canCreateProvider(bookData)).toBe(false);
    });
  });
});
