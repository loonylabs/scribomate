// @vitest-environment jsdom
/**
 * Tests for createWhiteboardSidepanelConfig + createWhiteboardSidepanelData.
 *
 * Covers the completion gate (`hasCompleteStory`) and the slimmed-down
 * sidepanel surface: only two tabs — `context` (always) and `export`
 * (once the story is complete). The Reader is no longer a sidepanel tab —
 * it lives in the page's left column.
 */

import { describe, it, expect } from 'vitest';
import {
  createWhiteboardSidepanelConfig,
  createWhiteboardSidepanelData,
  type WhiteboardSidepanelConfigProps,
} from '@/components/whiteboard/whiteboardSidepanelConfig';
import type {
  WhiteboardStoryConcept,
  GeneratedWhiteboardSection,
} from '@/shared/types/whiteboard-story.types';

const baseConcept = (): WhiteboardStoryConcept => ({
  title: 'A Test Story',
  genre: { name: 'Cozy', description: '' },
  plot: { premise: 'A neutral premise.', keyMoments: ['m1'] },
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

const baseSections = (): GeneratedWhiteboardSection[] => [
  { index: 0, title: 'First', content: 'Once upon a time.', wordCount: 4 },
  { index: 1, title: 'Last', content: 'The end.', wordCount: 2 },
];

function buildProps(overrides: Partial<WhiteboardSidepanelConfigProps> = {}): WhiteboardSidepanelConfigProps {
  return {
    whiteboardStory: { status: 'complete' },
    bookLanguage: 'de',
    storyTabData: {
      bookId: 'book-1',
      concept: baseConcept(),
      sections: baseSections(),
    },
    ...overrides,
  } as unknown as WhiteboardSidepanelConfigProps;
}

describe('createWhiteboardSidepanelConfig', () => {
  it('exposes only the context tab when no story is complete', () => {
    const config = createWhiteboardSidepanelConfig(
      buildProps({ whiteboardStory: { status: 'idle' } as unknown as WhiteboardSidepanelConfigProps['whiteboardStory'] }),
    );
    expect(Object.keys(config.tabs)).toEqual(['context']);
    expect(config.defaultTab).toBe('context');
  });

  it('adds only the export tab when the story is complete (Reader lives in the left column now)', () => {
    const config = createWhiteboardSidepanelConfig(buildProps());
    expect(Object.keys(config.tabs).sort()).toEqual(['context', 'export']);
    expect(config.defaultTab).toBe('context');
    expect(config.tabs.export?.hideTabsOnMobile).toBe(true);
    expect(config.tabs.story).toBeUndefined();
  });

  it('skips export tab when sections are empty even if status=complete', () => {
    const config = createWhiteboardSidepanelConfig(
      buildProps({
        storyTabData: {
          bookId: 'b',
          concept: baseConcept(),
          sections: [],
        },
      }),
    );
    expect(Object.keys(config.tabs)).toEqual(['context']);
  });
});

describe('createWhiteboardSidepanelData', () => {
  it('returns only context data when story is incomplete', () => {
    const data = createWhiteboardSidepanelData(
      buildProps({ whiteboardStory: { status: 'idle' } as unknown as WhiteboardSidepanelConfigProps['whiteboardStory'] }),
    );
    expect(data.export).toBeUndefined();
  });

  it('exposes export bookId when story is complete', () => {
    const data = createWhiteboardSidepanelData(buildProps());
    expect(data.export?.bookId).toBe('book-1');
  });

  it('skips export data when storyTabData has no bookId', () => {
    const data = createWhiteboardSidepanelData(
      buildProps({
        storyTabData: {
          concept: baseConcept(),
          sections: baseSections(),
        } as unknown as WhiteboardSidepanelConfigProps['storyTabData'],
      }),
    );
    expect(data.export).toBeUndefined();
  });
});
