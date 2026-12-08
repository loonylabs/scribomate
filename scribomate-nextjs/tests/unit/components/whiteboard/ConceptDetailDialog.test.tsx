// @vitest-environment jsdom
/**
 * ConceptDetailDialog tests — focused on the on-open reload behaviour.
 *
 * Regression: a stale `concept.setting.name` (e.g. after a story-only
 * pipeline re-run that overwrites whiteboardStoryConfig) made every
 * setting/title rename fail with `oldName mismatch`. Fix: trigger
 * `onReload()` whenever the dialog opens so the rename's oldName
 * matches what's actually persisted.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { ConceptDetailDialog } from '@/components/whiteboard/WhiteboardStoryFlow/ConceptDetailDialog';
import type { WhiteboardStoryConcept } from '@/shared/types/whiteboard-story.types';

vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({ t: (_k: string, fallback?: string) => fallback ?? _k }),
}));

vi.mock('@/lib/hooks/useBookCharacters', () => ({
  useBookCharacters: () => ({ characters: null, isLoading: false }),
}));

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

vi.mock('@/lib/services/api.client', () => ({
  apiClient: { patch: vi.fn().mockResolvedValue({ success: true }) },
}));

const concept: WhiteboardStoryConcept = {
  title: 'Test Buch',
  genre: { name: 'Kinderbuch', description: 'Test Genre' },
  plot: { premise: 'Test Premise', keyMoments: ['Test Moment'] },
  narrativeStyle: {
    tone: '',
    perspective: 'Personaler Erzähler',
    narrativeTechnique: 'Linear',
    temporalStructure: 'Chronologisch',
    tense: 'Präteritum',
    linguisticStyle: 'einfach',
    sentenceComplexity: 'kurz',
  },
  writingGuidance: { descriptionDensity: 'sparsam', avoidances: 'keine Klischees' },
  mainCharacter: { name: 'Alice', description: '', appearance: '', traits: [], speakingStyle: '' },
  supportingCharacters: [],
  setting: {
    name: 'Die Kleinstadt Rieselfeld und der verlassene Bauwagen',
    description: '',
    atmosphere: '',
    visualAesthetic: '',
  },
  sections: [],
};

describe('ConceptDetailDialog — onReload on open', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls onReload when the dialog opens', () => {
    const onReload = vi.fn();
    render(
      <ConceptDetailDialog
        visible
        concept={concept}
        onClose={() => {}}
        bookId="book-1"
        onReload={onReload}
      />,
    );

    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('does not call onReload while the dialog is hidden', () => {
    const onReload = vi.fn();
    render(
      <ConceptDetailDialog
        visible={false}
        concept={concept}
        onClose={() => {}}
        bookId="book-1"
        onReload={onReload}
      />,
    );

    expect(onReload).not.toHaveBeenCalled();
  });

  it('calls onReload again every time the dialog re-opens', () => {
    const onReload = vi.fn();
    const { rerender } = render(
      <ConceptDetailDialog
        visible
        concept={concept}
        onClose={() => {}}
        bookId="book-1"
        onReload={onReload}
      />,
    );
    expect(onReload).toHaveBeenCalledTimes(1);

    rerender(
      <ConceptDetailDialog
        visible={false}
        concept={concept}
        onClose={() => {}}
        bookId="book-1"
        onReload={onReload}
      />,
    );
    expect(onReload).toHaveBeenCalledTimes(1);

    rerender(
      <ConceptDetailDialog
        visible
        concept={concept}
        onClose={() => {}}
        bookId="book-1"
        onReload={onReload}
      />,
    );
    expect(onReload).toHaveBeenCalledTimes(2);
  });

  it('works when onReload is omitted (no-op)', () => {
    expect(() =>
      render(
        <ConceptDetailDialog
          visible
          concept={concept}
          onClose={() => {}}
          bookId="book-1"
        />,
      ),
    ).not.toThrow();
  });
});
