/**
 * WhiteboardDataProvider Unit Tests
 *
 * Tests the Whiteboard Story specific provider implementation.
 *
 * @see Architecture Plan: IllustrationDataProvider Abstraction Layer
 */

import { describe, it, expect, vi } from 'vitest';

import { WhiteboardDataProvider } from '@/lib/illustration/providers/WhiteboardDataProvider';
import type { ProviderBookData, SectionContent } from '@/lib/illustration/providers/types';

describe('WhiteboardDataProvider', () => {
  const createValidBookData = (overrides?: Partial<ProviderBookData>): ProviderBookData => ({
    book: {
      creationMode: 'whiteboard-story',
      whiteboardStoryConfig: {
        selectedLength: 'medium',
        sourceSessionId: 'session-456',
        generatedAt: '2024-01-15T10:00:00Z',
        concept: {
          title: 'The Space Adventure',
          premise: 'An astronaut discovers alien life on Mars.',
          mainCharacter: {
            name: 'Captain Nova',
            description: 'A brave space explorer',
            traits: ['courageous', 'intelligent'],
          },
          supportingCharacters: [
            { name: 'Robot X7', role: 'AI companion' },
            { name: 'Dr. Luna', role: 'Scientist' },
          ],
          setting: {
            name: 'Mars Colony',
            description: 'A futuristic base on Mars',
            atmosphere: 'mysterious',
          },
          tone: 'adventurous',
        },
      },
    },
    ...overrides,
  });

  describe('constructor', () => {
    it('should create provider with valid book data', () => {
      const bookData = createValidBookData();
      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });

      expect(provider).toBeDefined();
      expect(provider.mode).toBe('whiteboard-story');
    });

    it('should throw if whiteboardStoryConfig is missing (scaffold hard requirement)', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'whiteboard-story',
        },
      };

      expect(() => {
        new WhiteboardDataProvider({
          bookId: 'book-456',
          bookData,
          bookLanguage: 'en',
        });
      }).toThrow('Missing whiteboardStoryConfig');
    });

    it('tolerates missing concept within whiteboardStoryConfig (R39: characters live in entities)', () => {
      const bookData: ProviderBookData = {
        book: {
          creationMode: 'whiteboard-story',
          whiteboardStoryConfig: {
            selectedLength: 'medium',
          },
        },
      };

      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });
      expect(provider).toBeDefined();
      expect(provider.getStoryContext()).toEqual({ title: '', premise: '' });
      expect(provider.buildPremise()).toBe('');
    });
  });

  describe('getStoryContext', () => {
    it('should return story context from whiteboard concept', () => {
      const bookData = createValidBookData();
      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });

      const context = provider.getStoryContext();

      expect(context.title).toBe('The Space Adventure');
      expect(context.premise).toBe('An astronaut discovers alien life on Mars.');
      expect(context.mainCharacter?.name).toBe('Captain Nova');
      expect(context.supportingCharacters).toHaveLength(2);
      expect(context.supportingCharacters?.[0].name).toBe('Robot X7');
      expect(context.setting?.name).toBe('Mars Colony');
      expect(context.tone).toBe('adventurous');
    });
  });

  describe('buildPremise', () => {
    it('should return whiteboard concept premise', () => {
      const bookData = createValidBookData();
      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });

      expect(provider.buildPremise()).toBe('An astronaut discovers alien life on Mars.');
    });
  });

  describe('getCharacterExtractionMode', () => {
    it('should return all-characters mode', () => {
      const bookData = createValidBookData();
      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });

      expect(provider.getCharacterExtractionMode()).toBe('all-characters');
    });
  });

  describe('getSectionsForExtraction', () => {
    it('should return all sections (no limit)', () => {
      const bookData = createValidBookData();
      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });

      const sections: SectionContent[] = [
        { id: '1', title: 'Chapter 1', content: 'Content 1' },
        { id: '2', title: 'Chapter 2', content: 'Content 2' },
        { id: '3', title: 'Chapter 3', content: 'Content 3' },
        { id: '4', title: 'Chapter 4', content: 'Content 4' },
        { id: '5', title: 'Chapter 5', content: 'Content 5' },
      ];

      const result = provider.getSectionsForExtraction(sections);

      expect(result).toHaveLength(5);
    });
  });

  describe('getMaxSectionsForExtraction', () => {
    it('should return Infinity', () => {
      const bookData = createValidBookData();
      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });

      expect(provider.getMaxSectionsForExtraction()).toBe(Infinity);
    });
  });

  describe('hasExistingCharacters', () => {
    it('should return false', () => {
      const bookData = createValidBookData();
      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });

      expect(provider.hasExistingCharacters()).toBe(false);
    });
  });

  describe('needsCharacterExtraction', () => {
    it('should return true', () => {
      const bookData = createValidBookData();
      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });

      expect(provider.needsCharacterExtraction()).toBe(true);
    });
  });

  describe('getPersonalization', () => {
    it('should return undefined (no personalization for whiteboard)', () => {
      const bookData = createValidBookData();
      const provider = new WhiteboardDataProvider({
        bookId: 'book-456',
        bookData,
        bookLanguage: 'en',
      });

      expect(provider.getPersonalization()).toBeUndefined();
    });
  });
});
