/**
 * Unit tests for data-extractor.ts and prompt-formatter.ts (story concept)
 *
 * Tests the extraction of context data from request bodies,
 * especially the BookSections logic for previous section content
 * and concept extraction for whiteboard-story / story-spark books.
 */
import { describe, it, expect } from 'vitest';
import { extractContextData } from '@/shared/utils/request-parser/data-extractor';
import { formatBookContext } from '@/shared/utils/request-parser/prompt-formatter';

describe('extractContextData', () => {
  describe('basic extraction', () => {
    it('returns userInstruction from string input', () => {
      const result = extractContextData('Simple prompt');
      expect(result.userInstruction).toBe('Simple prompt');
    });

    it('extracts userInstruction from parsed request', () => {
      const result = extractContextData({
        userInstruction: 'Test instruction',
      });
      expect(result.userInstruction).toBe('Test instruction');
    });

    it('extracts currentSectionIndex correctly', () => {
      const result = extractContextData({
        currentSectionIndex: 2,
        sections: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      });
      expect(result.currentSectionIndex).toBe(2);
    });

    it('handles currentSectionIndex of 0 correctly', () => {
      const result = extractContextData({
        currentSectionIndex: 0,
        sections: [{ name: 'First Section' }],
      });
      expect(result.currentSectionIndex).toBe(0);
    });
  });

  describe('previous sections extraction', () => {
    it('extracts previous sections when currentSectionIndex > 0', () => {
      const result = extractContextData({
        currentSectionIndex: 2,
        sections: [
          { name: 'Chapter 1', description: 'First' },
          { name: 'Chapter 2', description: 'Second' },
          { name: 'Chapter 3', description: 'Third' },
        ],
      });

      expect(result.previousSections).toBeDefined();
      expect(result.previousSections).toHaveLength(2);
      expect(result.previousSections![0].name).toBe('Chapter 1');
      expect(result.previousSections![1].name).toBe('Chapter 2');
    });

    it('returns no previous sections for first section', () => {
      const result = extractContextData({
        currentSectionIndex: 0,
        sections: [{ name: 'Chapter 1' }],
      });

      expect(result.previousSections).toBeUndefined();
    });
  });

  describe('BookSections content extraction (Entity Schema Refactoring)', () => {
    it('extracts fullDraft from bookSections rewrite (primary priority)', () => {
      const result = extractContextData({
        currentSectionIndex: 1,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
        ],
        bookSections: [
          {
            id: 'section-1',
            name: 'Chapter 1',
            selectedDraft: { content: 'Draft content' },
            rewrite: { content: 'Rewritten content - should be used' },
            summary: { timeframe: 'Day 1' },
          },
          {
            id: 'section-2',
            name: 'Chapter 2',
          },
        ],
      });

      expect(result.previousSections).toBeDefined();
      expect(result.previousSections![0].fullDraft).toBe('Rewritten content - should be used');
    });

    it('extracts fullDraft from bookSections selectedDraft when no rewrite', () => {
      const result = extractContextData({
        currentSectionIndex: 1,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
        ],
        bookSections: [
          {
            id: 'section-1',
            name: 'Chapter 1',
            selectedDraft: { content: 'Draft content - should be used' },
            // No rewrite
          },
          {
            id: 'section-2',
            name: 'Chapter 2',
          },
        ],
      });

      expect(result.previousSections).toBeDefined();
      expect(result.previousSections![0].fullDraft).toBe('Draft content - should be used');
    });

    it('extracts summary from bookSections', () => {
      const mockSummary = {
        timeframe: 'Morning to evening',
        characters: ['Alice', 'Bob'],
        locations: ['Forest', 'Castle'],
        plotProgression: 'Hero begins journey',
      };

      const result = extractContextData({
        currentSectionIndex: 1,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
        ],
        bookSections: [
          {
            id: 'section-1',
            name: 'Chapter 1',
            rewrite: { content: 'Some content' },
            summary: mockSummary,
          },
          {
            id: 'section-2',
            name: 'Chapter 2',
          },
        ],
      });

      expect(result.previousSections![0].summary).toEqual(mockSummary);
    });

    it('extracts summaries for ALL previous sections from bookSections (not just last)', () => {
      // This tests the bug fix where only the last previous section was getting its summary
      const summary1 = {
        timeframe: 'Day 1',
        characters: ['Alice'],
        plotProgression: 'Introduction',
      };
      const summary2 = {
        timeframe: 'Day 2',
        characters: ['Alice', 'Bob'],
        plotProgression: 'Rising action',
      };

      const result = extractContextData({
        currentSectionIndex: 2, // Working on Chapter 3
        sections: [
          { name: 'Chapter 1', description: 'First chapter' },
          { name: 'Chapter 2', description: 'Second chapter' },
          { name: 'Chapter 3', description: 'Third chapter' },
        ],
        bookSections: [
          {
            id: 'section-0',
            name: 'Chapter 1',
            summary: summary1,
            rewrite: { content: 'Content of chapter 1' },
          },
          {
            id: 'section-1',
            name: 'Chapter 2',
            summary: summary2,
            rewrite: { content: 'Content of chapter 2' },
          },
          {
            id: 'section-2',
            name: 'Chapter 3',
            // Current section - no content yet
          },
        ],
      });

      // Both previous sections should have their summaries
      expect(result.previousSections).toHaveLength(2);
      expect(result.previousSections![0].summary).toEqual(summary1);
      expect(result.previousSections![0].name).toBe('Chapter 1');
      expect(result.previousSections![1].summary).toEqual(summary2);
      expect(result.previousSections![1].name).toBe('Chapter 2');
      // Only the last previous section gets fullDraft
      expect(result.previousSections![0].fullDraft).toBeUndefined();
      expect(result.previousSections![1].fullDraft).toBe('Content of chapter 2');
    });

    it('handles mixed scenario: some sections have summaries, some do not', () => {
      const summary1 = { timeframe: 'Day 1', plotProgression: 'Start' };
      // Section 2 has no summary

      const result = extractContextData({
        currentSectionIndex: 2,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
          { name: 'Chapter 3' },
        ],
        bookSections: [
          { id: 'section-0', summary: summary1 },
          { id: 'section-1' }, // No summary
          { id: 'section-2' },
        ],
      });

      expect(result.previousSections).toHaveLength(2);
      expect(result.previousSections![0].summary).toEqual(summary1);
      expect(result.previousSections![1].summary).toBeUndefined();
    });

    it('handles missing bookSections gracefully', () => {
      const result = extractContextData({
        currentSectionIndex: 1,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
        ],
        // No bookSections provided
      });

      expect(result.previousSections).toBeDefined();
      expect(result.previousSections![0].fullDraft).toBeUndefined();
    });

    it('handles empty bookSections array', () => {
      const result = extractContextData({
        currentSectionIndex: 1,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
        ],
        bookSections: [],
      });

      expect(result.previousSections).toBeDefined();
      expect(result.previousSections![0].fullDraft).toBeUndefined();
    });

    it('handles bookSection without content', () => {
      const result = extractContextData({
        currentSectionIndex: 1,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
        ],
        bookSections: [
          {
            id: 'section-1',
            name: 'Chapter 1',
            // No selectedDraft, no rewrite
            currentStep: 'beats',
          },
          {
            id: 'section-2',
            name: 'Chapter 2',
          },
        ],
      });

      expect(result.previousSections![0].fullDraft).toBeUndefined();
    });
  });

  describe('no legacy fallback (clean code)', () => {
    it('does not fall back to finalizedSections - bookSections is the only source', () => {
      const result = extractContextData({
        currentSectionIndex: 1,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
        ],
        bookSections: [
          { id: 'section-1', name: 'Chapter 1' }, // No content
        ],
        scribomateBookData: {
          book: {
            finalizedSections: {
              'section-0': {
                rewrite: { content: 'Legacy content - should be ignored' },
              },
            },
          },
        },
      });

      // No fallback to legacy - fullDraft should be undefined
      expect(result.previousSections![0].fullDraft).toBeUndefined();
    });
  });

  describe('characters extraction', () => {
    it('extracts characters from request body', () => {
      const mockCharacters = [
        { name: 'Alice', description: 'Protagonist' },
        { name: 'Bob', description: 'Antagonist' },
      ];

      const result = extractContextData({
        characters: mockCharacters,
        scribomateBookData: {
          book: {
            bookType: 'novel',
          },
        },
      });

      expect(result.bookContext?.characters).toEqual(mockCharacters);
    });

    it('prefers request characters over scribomateBookData characters', () => {
      const requestCharacters = [{ name: 'FromRequest' }];
      const bookCharacters = [{ name: 'FromBook' }];

      const result = extractContextData({
        characters: requestCharacters,
        scribomateBookData: {
          book: {
            bookType: 'novel',
            characters: bookCharacters,
          },
        },
      });

      expect(result.bookContext?.characters).toEqual(requestCharacters);
    });
  });

  describe('polish and sectionData extraction (Summary UseCase fix)', () => {
    it('extracts currentPolish from top-level polish field', () => {
      const mockPolish = {
        id: 'polished_123',
        title: 'Chapter 1',
        content: 'This is the polished content of the section...',
        basedOnDraft: 'draft_123',
        polishedAt: '2025-01-01T00:00:00.000Z',
      };

      const result = extractContextData({
        polish: mockPolish,
        currentSectionIndex: 0,
      });

      expect(result.currentPolish).toEqual(mockPolish);
    });

    it('extracts currentPolish from bookContext when not at top-level', () => {
      const mockPolish = {
        id: 'polished_123',
        title: 'Chapter 1',
        content: 'Polished content from bookContext...',
      };

      const result = extractContextData({
        prompt: {
          bookContext: {
            currentPolish: mockPolish,
          },
        },
        currentSectionIndex: 0,
      });

      expect(result.currentPolish).toEqual(mockPolish);
    });

    it('prefers top-level polish over bookContext.currentPolish', () => {
      const topLevelPolish = { id: 'top-level', content: 'From top level' };
      const bookContextPolish = { id: 'book-context', content: 'From bookContext' };

      const result = extractContextData({
        polish: topLevelPolish,
        prompt: {
          bookContext: {
            currentPolish: bookContextPolish,
          },
        },
      });

      expect(result.currentPolish).toEqual(topLevelPolish);
    });

    it('extracts sectionData from sections array using currentSectionIndex', () => {
      const result = extractContextData({
        currentSectionIndex: 1,
        sections: [
          { name: 'Chapter 1', description: 'First chapter' },
          { name: 'Chapter 2', description: 'Second chapter' },
          { name: 'Chapter 3', description: 'Third chapter' },
        ],
      });

      expect(result.sectionData).toBeDefined();
      expect(result.sectionData.sectionNr).toBe(2); // 1-based
      expect(result.sectionData.name).toBe('Chapter 2');
      expect(result.sectionData.description).toBe('Second chapter');
    });

    it('handles missing section gracefully when extracting sectionData', () => {
      const result = extractContextData({
        currentSectionIndex: 5, // Out of bounds
        sections: [
          { name: 'Chapter 1' },
        ],
      });

      // sectionData should not be set if currentSection is not found
      expect(result.sectionData).toBeUndefined();
    });
  });

  describe('next sections extraction', () => {
    it('extracts next sections for planning', () => {
      const result = extractContextData({
        currentSectionIndex: 1,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
          { name: 'Chapter 3', description: 'The climax' },
          { name: 'Chapter 4', description: 'Resolution' },
        ],
      });

      expect(result.nextSections).toBeDefined();
      expect(result.nextSections).toHaveLength(2); // Chapters 3 and 4
      expect(result.nextSections![0].name).toBe('Chapter 3');
      expect(result.nextSections![1].name).toBe('Chapter 4');
    });

    it('returns empty array for last section', () => {
      const result = extractContextData({
        currentSectionIndex: 2,
        sections: [
          { name: 'Chapter 1' },
          { name: 'Chapter 2' },
          { name: 'Chapter 3' },
        ],
      });

      expect(result.nextSections).toBeDefined();
      expect(result.nextSections).toHaveLength(0);
    });
  });

  describe('story concept extraction (whiteboard-story / story-spark)', () => {
    it('extracts concept from whiteboardStoryConfig for whiteboard-story books', () => {
      const mockConcept = {
        title: 'The Brave Fox',
        premise: 'A little fox goes on an adventure.',
        mainCharacter: { name: 'Felix', description: 'A brave fox', traits: ['courageous', 'curious'] },
        supportingCharacters: [{ name: 'Owl', role: 'Wise mentor' }],
        setting: { name: 'Enchanted Forest', description: 'A magical forest', atmosphere: 'mystical' },
        tone: 'adventurous and warm',
        sections: [{ index: 0, title: 'The Beginning', outline: 'Felix leaves home.' }],
      };

      const result = extractContextData({
        scribomateBookData: {
          book: {
            bookType: 'childrens_book',
            creationMode: 'whiteboard-story',
            whiteboardStoryConfig: {
              concept: mockConcept,
              selectedLength: 'medium',
              sourceSessionId: 'session-123',
              generatedAt: '2026-01-01',
            },
          },
        },
      });

      expect(result.bookContext).toBeDefined();
      expect(result.bookContext!.storyConcept).toEqual(mockConcept);
      expect(result.bookContext!.bookType).toBe('childrens_book');
    });

    it('extracts concept from top-level for story-spark books', () => {
      const mockConcept = {
        title: 'Mia and the Stars',
        premise: 'A girl discovers she can talk to stars.',
        mainCharacter: { name: 'Mia', description: 'Curious girl', traits: ['imaginative'] },
        chapters: [{ index: 0, title: 'Stargazing', outline: 'Mia sees a falling star.' }],
      };

      const result = extractContextData({
        scribomateBookData: {
          book: {
            bookType: 'childrens_book',
            creationMode: 'mira',
          },
          concept: mockConcept,
        },
      });

      expect(result.bookContext).toBeDefined();
      expect(result.bookContext!.storyConcept).toEqual(mockConcept);
      expect(result.bookContext!.bookType).toBe('childrens_book');
    });

    it('does not set storyConcept when no concept exists', () => {
      const result = extractContextData({
        scribomateBookData: {
          book: {
            bookType: 'novel',
            genre: { name: 'Fantasy' },
          },
        },
      });

      expect(result.bookContext).toBeDefined();
      expect(result.bookContext!.storyConcept).toBeUndefined();
      expect(result.bookContext!.genre).toEqual({ name: 'Fantasy' });
    });

    it('preserves entity fields alongside storyConcept (book-creator books have no concept)', () => {
      const result = extractContextData({
        scribomateBookData: {
          book: {
            bookType: 'novel',
            genre: { name: 'Sci-Fi' },
            setting: { name: 'Space Station' },
          },
        },
      });

      expect(result.bookContext!.genre).toEqual({ name: 'Sci-Fi' });
      expect(result.bookContext!.setting).toEqual({ name: 'Space Station' });
      expect(result.bookContext!.storyConcept).toBeUndefined();
    });

    it('extracts concept from whiteboardStoryDraft for in-progress whiteboard-story books', () => {
      const mockConcept = {
        title: 'Hugo hat die Ruhe weg',
        premise: 'A slow turtle discovers what really matters.',
        mainCharacter: { name: 'Hugo', description: 'A dreamy turtle', traits: ['calm', 'observant'] },
        setting: { name: 'Die Sonnenhalde', description: 'A sunny hillside', atmosphere: 'Peaceful' },
      };

      const result = extractContextData({
        scribomateBookData: {
          book: {
            bookType: 'childrens_book',
            creationMode: 'whiteboard-story',
            whiteboardStoryDraft: {
              status: 'previewingConcept',
              concept: mockConcept,
              selectedLength: 'epic',
              sourceSessionId: 'session-456',
              updatedAt: '2026-02-09T22:00:00Z',
            },
          },
        },
      });

      expect(result.bookContext).toBeDefined();
      expect(result.bookContext!.storyConcept).toEqual(mockConcept);
      expect(result.bookContext!.bookType).toBe('childrens_book');
    });

    it('prefers whiteboardStoryConfig concept over draft concept', () => {
      const configConcept = { title: 'Completed Story', premise: 'From config' };
      const draftConcept = { title: 'Draft Story', premise: 'Should not be used' };

      const result = extractContextData({
        scribomateBookData: {
          book: {
            bookType: 'childrens_book',
            whiteboardStoryConfig: { concept: configConcept },
            whiteboardStoryDraft: { status: 'previewingConcept', concept: draftConcept, sourceSessionId: 's', updatedAt: '' },
          },
        },
      });

      expect(result.bookContext!.storyConcept).toEqual(configConcept);
    });

    it('prefers whiteboardStoryConfig concept over top-level concept', () => {
      const whiteboardConcept = { title: 'Whiteboard Story', premise: 'From whiteboard' };
      const topLevelConcept = { title: 'Top Level', premise: 'Should not be used' };

      const result = extractContextData({
        scribomateBookData: {
          book: {
            bookType: 'childrens_book',
            whiteboardStoryConfig: { concept: whiteboardConcept },
          },
          concept: topLevelConcept,
        },
      });

      expect(result.bookContext!.storyConcept).toEqual(whiteboardConcept);
    });
  });
});

describe('formatBookContext with storyConcept', () => {
  it('formats whiteboard-story concept into BUCHKONTEXT', () => {
    const formatted = formatBookContext({
      bookType: 'childrens_book',
      storyConcept: {
        premise: 'A brave fox explores the enchanted forest.',
        mainCharacter: { name: 'Felix', description: 'A courageous fox', traits: ['brave', 'curious'] },
        supportingCharacters: [{ name: 'Owl', role: 'Wise mentor' }],
        setting: { name: 'Enchanted Forest', description: 'A magical forest', atmosphere: 'mystical' },
        tone: 'adventurous and warm',
        sections: [{ index: 0, title: 'The Beginning', outline: 'Felix leaves home.' }],
      },
    });

    expect(formatted).toContain('BUCHKONTEXT');
    expect(formatted).toContain('childrens_book');
    expect(formatted).toContain('Prämisse');
    expect(formatted).toContain('brave fox');
    expect(formatted).toContain('Felix');
    expect(formatted).toContain('brave, curious');
    expect(formatted).toContain('Owl');
    expect(formatted).toContain('Enchanted Forest');
    expect(formatted).toContain('mystical');
    expect(formatted).toContain('adventurous and warm');
    expect(formatted).toContain('The Beginning');
  });

  it('formats story-spark concept (without setting/tone)', () => {
    const formatted = formatBookContext({
      bookType: 'childrens_book',
      storyConcept: {
        premise: 'Mia discovers magic.',
        mainCharacter: { name: 'Mia', description: 'A curious girl', traits: ['imaginative'] },
        chapters: [{ index: 0, title: 'Stargazing', outline: 'Mia sees a star.' }],
      },
    });

    expect(formatted).toContain('BUCHKONTEXT');
    expect(formatted).toContain('Mia');
    expect(formatted).toContain('Stargazing');
    // No setting/tone in story-spark concept
    expect(formatted).not.toContain('Setting');
    expect(formatted).not.toContain('Ton');
  });

  it('returns empty concept sections gracefully', () => {
    const formatted = formatBookContext({
      bookType: 'novel',
      storyConcept: {},
    });

    expect(formatted).toContain('BUCHKONTEXT');
    expect(formatted).toContain('novel');
  });

  it('does not include concept when storyConcept is undefined', () => {
    const formatted = formatBookContext({
      bookType: 'novel',
      genre: { name: 'Fantasy' },
    });

    expect(formatted).toContain('BUCHKONTEXT');
    expect(formatted).not.toContain('Prämisse');
  });
});
