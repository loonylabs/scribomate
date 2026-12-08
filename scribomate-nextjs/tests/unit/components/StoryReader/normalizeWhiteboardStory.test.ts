import { describe, it, expect } from 'vitest';
import { normalizeWhiteboardStory } from '@/components/shared/StoryReader/normalizeWhiteboardStory';
import type {
  WhiteboardStoryConcept,
  GeneratedWhiteboardSection,
} from '@/shared/types/whiteboard-story.types';

const baseConcept = (): WhiteboardStoryConcept => ({
  title: 'Test Title',
  genre: { name: 'Cozy', description: '' },
  plot: { premise: 'A cozy premise.', keyMoments: ['m1'] },
  setting: { name: 's', description: '', atmosphere: '' },
  narrativeStyle: {
    tone: 't',
    perspective: 'p',
    narrativeTechnique: 'n',
    temporalStructure: 'ts',
    tense: 'te',
    linguisticStyle: 'l',
    sentenceComplexity: 'sc',
  },
  writingGuidance: { descriptionDensity: 'd', avoidances: 'a' },
  sections: [],
});

describe('normalizeWhiteboardStory', () => {
  it('maps title, pitch (premise), and mode=whiteboard', () => {
    const result = normalizeWhiteboardStory({
      bookId: 'book-1',
      concept: baseConcept(),
      sections: [],
    });

    expect(result.bookId).toBe('book-1');
    expect(result.title).toBe('Test Title');
    expect(result.pitch).toBe('A cozy premise.');
    expect(result.mode).toBe('whiteboard');
    expect(result.sections).toEqual([]);
  });

  it('sorts sections by index and assigns display order', () => {
    const sections: GeneratedWhiteboardSection[] = [
      { index: 2, title: 'Third', content: 'c three', wordCount: 2 },
      { index: 0, title: 'First', content: 'c one', wordCount: 2 },
      { index: 1, title: 'Second', content: 'c two', wordCount: 2 },
    ];

    const result = normalizeWhiteboardStory({
      bookId: 'b',
      concept: baseConcept(),
      sections,
    });

    expect(result.sections.map((s) => s.name)).toEqual(['First', 'Second', 'Third']);
    expect(result.sections.map((s) => s.order)).toEqual([0, 1, 2]);
    expect(result.sections.map((s) => s.id)).toEqual([
      'wb-section-0',
      'wb-section-1',
      'wb-section-2',
    ]);
  });

  it('computes wordCount when missing', () => {
    const sections = [
      { index: 0, title: 't', content: 'one two three four', wordCount: undefined as unknown as number },
    ];

    const result = normalizeWhiteboardStory({
      bookId: 'b',
      concept: baseConcept(),
      sections,
    });

    expect(result.sections[0]!.wordCount).toBe(4);
  });

  it('treats empty content as 0 words', () => {
    const sections = [
      { index: 0, title: 't', content: '   ', wordCount: undefined as unknown as number },
    ];

    const result = normalizeWhiteboardStory({
      bookId: 'b',
      concept: baseConcept(),
      sections,
    });

    expect(result.sections[0]!.wordCount).toBe(0);
  });
});
