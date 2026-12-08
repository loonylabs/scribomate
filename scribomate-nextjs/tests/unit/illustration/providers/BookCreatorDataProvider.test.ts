/**
 * BookCreatorDataProvider Unit Tests
 *
 * Tests the Book Creator specific provider implementation.
 *
 * @see Architecture Plan: IllustrationDataProvider Abstraction Layer
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock api.client
vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

// Mock API endpoints
vi.mock('@/config/api.endpoints', () => ({
  API_ENDPOINTS: {
    WORLD_ENTITIES: (worldId: string) => `/api/worlds/${worldId}/entities`,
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

import { BookCreatorDataProvider } from '@/lib/illustration/providers/BookCreatorDataProvider';
import { apiClient } from '@/lib/services/api.client';
import type { ProviderBookData, ExistingCharacterEntity } from '@/lib/illustration/providers/types';

describe('BookCreatorDataProvider', () => {
  const createValidBookData = (overrides?: Partial<ProviderBookData>): ProviderBookData => ({
    book: {
      creationMode: 'book-creator',
      title: 'The Dark Knight Returns',
      worldId: 'world-789',
      genre: {
        name: 'Fantasy',
        description: 'A world of magic and mythical creatures.',
        coreElements: ['magic', 'quests', 'dragons'],
      },
      plot: {
        name: 'Hero Journey',
        description: 'A young warrior must save the kingdom from darkness.',
        keyMoments: ['call to adventure', 'final battle'],
      },
      narrative: {
        name: 'Third Person',
        description: 'An omniscient narrator guides the reader through events.',
        narrativeTechnique: 'omniscient',
        temporalStructure: 'linear',
        perspective: 'third-person',
      },
      setting: {
        name: 'Kingdom of Aldoria',
        description: 'A medieval fantasy realm',
        location: 'Aldoria',
        timePeriod: 'medieval',
      },
    },
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('constructor', () => {
    it('should create provider with valid book data', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      expect(provider).toBeDefined();
      expect(provider.mode).toBe('book-creator');
    });

    it('should throw if book metadata is missing', () => {
      const bookData: ProviderBookData = {};

      expect(() => {
        new BookCreatorDataProvider({
          bookId: 'book-789',
          bookData,
          bookLanguage: 'de',
        });
      }).toThrow('Missing book metadata');
    });

    it('should throw if both genre and plot are missing', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'book-creator',
          title: 'Test Book',
        },
      };

      expect(() => {
        new BookCreatorDataProvider({
          bookId: 'book-789',
          bookData,
          bookLanguage: 'de',
        });
      }).toThrow('Missing genre and plot');
    });

    it('should not throw if only genre is present', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'book-creator',
          genre: {
            name: 'Fantasy',
            description: 'A magical world.',
          },
        },
      };

      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      expect(provider).toBeDefined();
    });
  });

  describe('getStoryContext', () => {
    it('should return story context from book metadata', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const context = provider.getStoryContext();

      expect(context.title).toBe('The Dark Knight Returns');
      expect(context.premise).toContain('magic and mythical creatures');
      expect(context.premise).toContain('save the kingdom');
      expect(context.setting?.name).toBe('Kingdom of Aldoria');
    });

    it('should use Untitled if no title', () => {
      const bookData = createValidBookData();
      delete bookData.book!.title;

      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const context = provider.getStoryContext();
      expect(context.title).toBe('Untitled');
    });
  });

  describe('buildPremise', () => {
    it('should combine genre, plot, and narrative descriptions', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const premise = provider.buildPremise();

      expect(premise).toContain('A world of magic and mythical creatures');
      expect(premise).toContain('A young warrior must save the kingdom');
      expect(premise).toContain('An omniscient narrator guides');
    });

    it('should work with only genre description', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'book-creator',
          genre: {
            name: 'Fantasy',
            description: 'A magical world.',
          },
        },
      };

      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      expect(provider.buildPremise()).toBe('A magical world.');
    });

    it('should throw if no descriptions available', () => {
      // Create bookData with empty descriptions
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'book-creator',
          genre: {
            name: 'Fantasy',
            description: '', // Empty
          },
          plot: {
            name: 'Hero',
            description: '', // Empty
          },
        },
      };

      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      expect(() => provider.buildPremise()).toThrow('No descriptions available for premise');
    });
  });

  describe('hasExistingCharacters', () => {
    it('should return true', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      expect(provider.hasExistingCharacters()).toBe(true);
    });
  });

  describe('needsCharacterExtraction', () => {
    it('should return false', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      expect(provider.needsCharacterExtraction()).toBe(false);
    });
  });

  describe('getExistingCharacters', () => {
    it('should load characters from API', async () => {
      const mockEntities = {
        entities: [
          {
            id: 'char-1',
            entityType: 'character',
            name: 'Sir Aldric',
            description: 'A noble knight',
            data: {
              appearance: 'Tall, silver armor',
              strengths: ['brave', 'loyal'],
            },
          },
          {
            id: 'char-2',
            entityType: 'character',
            name: 'Lady Morgana',
            description: 'A powerful sorceress',
            data: {
              appearance: 'Dark robes, green eyes',
            },
          },
          {
            id: 'loc-1',
            entityType: 'location',
            name: 'Castle',
            description: 'A grand castle',
          },
        ],
      };

      vi.mocked(apiClient.get).mockResolvedValue(mockEntities);

      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const characters = await provider.getExistingCharacters();

      expect(characters).toHaveLength(2); // Only characters, not location
      expect(characters[0].name).toBe('Sir Aldric');
      expect(characters[0].appearance).toBe('Tall, silver armor');
      expect(characters[1].name).toBe('Lady Morgana');
    });

    it('should cache characters after first load', async () => {
      const mockEntities = {
        entities: [
          {
            id: 'char-1',
            entityType: 'character',
            name: 'Hero',
            description: 'The hero',
          },
        ],
      };

      vi.mocked(apiClient.get).mockResolvedValue(mockEntities);

      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      await provider.getExistingCharacters();
      await provider.getExistingCharacters();
      await provider.getExistingCharacters();

      expect(apiClient.get).toHaveBeenCalledTimes(1);
    });

    it('should return empty array if no worldId', async () => {
      const bookData = createValidBookData();
      delete bookData.book!.worldId;

      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const characters = await provider.getExistingCharacters();

      expect(characters).toEqual([]);
      expect(apiClient.get).not.toHaveBeenCalled();
    });

    it('should throw on API error', async () => {
      vi.mocked(apiClient.get).mockRejectedValue(new Error('API Error'));

      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      await expect(provider.getExistingCharacters()).rejects.toThrow('API Error');
    });
  });

  describe('transformToIllustrationCharacters', () => {
    it('should transform existing characters to IllustrationCharacter format', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const existing: ExistingCharacterEntity[] = [
        {
          id: 'char-1',
          name: 'Sir Aldric',
          description: 'A noble knight',
          appearance: 'Tall with silver armor',
          traits: ['brave', 'loyal'],
        },
      ];

      const result = provider.transformToIllustrationCharacters(existing);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('char-1');
      expect(result[0].entityId).toBe('char-1');
      expect(result[0].source).toBe('book-creator');
      expect(result[0].defaultRender?.visualDescription).toContain('A noble knight');
      expect(result[0].defaultRender?.visualDescription).toContain('Tall with silver armor');
      expect(result[0].defaultRender?.visualDescription).toContain('Traits: brave, loyal');
    });

    it('should throw if character has no description or appearance', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const existing: ExistingCharacterEntity[] = [
        {
          id: 'char-1',
          name: 'Empty Character',
        },
      ];

      expect(() => provider.transformToIllustrationCharacters(existing)).toThrow(
        'has no description or appearance'
      );
    });
  });

  describe('getCharacterExtractionMode', () => {
    it('should return all-characters mode', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      expect(provider.getCharacterExtractionMode()).toBe('all-characters');
    });
  });

  describe('getMaxSectionsForExtraction', () => {
    it('should return Infinity', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      expect(provider.getMaxSectionsForExtraction()).toBe(Infinity);
    });
  });

  describe('sectionHasContent', () => {
    it('should return true for section with selectedDraft content', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const section = {
        id: 'section-1',
        name: 'Chapter 1',
        selectedDraft: { content: 'The hero embarked on the journey...' },
      };

      expect(provider.sectionHasContent(section)).toBe(true);
    });

    it('should return false for section without selectedDraft', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const section = {
        id: 'section-1',
        name: 'Chapter 1',
      };

      expect(provider.sectionHasContent(section)).toBe(false);
    });

    it('should return false for section with empty selectedDraft content', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const section = {
        id: 'section-1',
        name: 'Chapter 1',
        selectedDraft: { content: '' },
      };

      expect(provider.sectionHasContent(section)).toBe(false);
    });
  });

  describe('getSectionContent', () => {
    it('should return selectedDraft content', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const section = {
        id: 'section-1',
        name: 'Chapter 1',
        selectedDraft: { content: 'The hero embarked on the journey...' },
      };

      expect(provider.getSectionContent(section)).toBe('The hero embarked on the journey...');
    });

    it('should return empty string for section without content', () => {
      const bookData = createValidBookData();
      const provider = new BookCreatorDataProvider({
        bookId: 'book-789',
        bookData,
        bookLanguage: 'de',
      });

      const section = {
        id: 'section-1',
        name: 'Chapter 1',
      };

      expect(provider.getSectionContent(section)).toBe('');
    });
  });
});
