// @vitest-environment jsdom
/**
 * Unit tests for TextStatsPanel component
 * Tests critique integration and interaction with text analysis panel
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TextStatsPanel, TextStats } from '@/components/shared/TextStatsPanel';
import type { CritiqueCategoryResult } from '@/types/ScribomateBookData';

// Mock i18next
vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string, fallback: string) => fallback,
  }),
}));

// Mock ThemeContext
vi.mock('@/lib/contexts/ThemeContext', () => ({
  useTheme: () => ({ isDarkMode: false }),
}));

describe('TextStatsPanel', () => {
  const defaultStats: TextStats = {
    wordRepetitions: [
      { word: 'test', count: 5 },
      { word: 'example', count: 3 },
    ],
    weakVerbs: [
      { word: 'sein', count: 4 },
    ],
    fillerWords: [
      { word: 'auch', count: 2 },
    ],
    sentenceLength: {
      tooLong: 2,
      tooShort: 1,
      total: 10,
      averageLength: 15,
    },
    dialogues: {
      count: 0,
      percentage: 0,
    },
  };

  const defaultProps = {
    stats: defaultStats,
    activeWord: null,
    onWordClick: vi.fn(),
    onSynonymRequest: vi.fn(),
    isLoadingSynonyms: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('basic rendering', () => {
    it('should render text analysis panel with all sections', () => {
      render(<TextStatsPanel {...defaultProps} />);

      expect(screen.getByText('Text Analysis')).toBeInTheDocument();
      expect(screen.getByText('Word Repetitions')).toBeInTheDocument();
      expect(screen.getByText('Weak Verbs')).toBeInTheDocument();
      expect(screen.getByText('Filler Words')).toBeInTheDocument();
      expect(screen.getByText('Sentence Length')).toBeInTheDocument();
    });

    it('should display word repetitions with counts', () => {
      render(<TextStatsPanel {...defaultProps} />);

      expect(screen.getByText('test')).toBeInTheDocument();
      expect(screen.getByText('(5x)')).toBeInTheDocument();
      expect(screen.getByText('example')).toBeInTheDocument();
      expect(screen.getByText('(3x)')).toBeInTheDocument();
    });
  });

  describe('word click handling', () => {
    it('should call onWordClick when a word is clicked', () => {
      const onWordClick = vi.fn();
      render(<TextStatsPanel {...defaultProps} onWordClick={onWordClick} />);

      const testWord = screen.getByText('test');
      fireEvent.click(testWord.closest('[role="button"]') || testWord);

      expect(onWordClick).toHaveBeenCalledWith('test');
    });

    it('should deselect when the same word is clicked again', () => {
      const onWordClick = vi.fn();
      render(<TextStatsPanel {...defaultProps} activeWord="test" onWordClick={onWordClick} />);

      const testWord = screen.getByText('test');
      fireEvent.click(testWord.closest('[role="button"]') || testWord);

      expect(onWordClick).toHaveBeenCalledWith(''); // Deselect
    });
  });

  describe('critique integration', () => {
    const mockCritiqueCategories: CritiqueCategoryResult[] = [
      {
        id: 'crit-1',
        category: 'wordVariety',
        categoryLabel: 'Word Variety',
        score: 4,
        issues: ['Repetitive vocabulary'],
        examples: ['The word "test" is overused'],
        explanation: 'The text lacks vocabulary diversity',
        suggestions: ['Use more synonyms'],
        analyzedAt: new Date().toISOString(),
      },
      {
        id: 'crit-2',
        category: 'sentenceStructure',
        categoryLabel: 'Sentence Structure',
        score: 8, // This should NOT be shown (score >= 7)
        issues: [],
        examples: [],
        explanation: 'Good sentence structure',
        suggestions: [],
        analyzedAt: new Date().toISOString(),
      },
      {
        id: 'crit-3',
        category: 'logicFlow',
        categoryLabel: 'Logic Flow',
        score: 3,
        issues: ['Inconsistent narrative'],
        examples: ['The timeline jumps unexpectedly'],
        explanation: 'Story flow needs improvement',
        suggestions: ['Add transitions', 'Clarify timeline'],
        analyzedAt: new Date().toISOString(),
      },
    ];

    it('should render Critique Findings section when critiqueCategories provided', () => {
      render(
        <TextStatsPanel
          {...defaultProps}
          critiqueCategories={mockCritiqueCategories}
        />
      );

      expect(screen.getByText('Critique Findings')).toBeInTheDocument();
    });

    it('should show all critique categories regardless of score', () => {
      render(
        <TextStatsPanel
          {...defaultProps}
          critiqueCategories={mockCritiqueCategories}
        />
      );

      // All scores should be shown (4, 3, and 8)
      expect(screen.getByText('Word Variety')).toBeInTheDocument();
      expect(screen.getByText('Logic Flow')).toBeInTheDocument();
      expect(screen.getByText('Sentence Structure')).toBeInTheDocument();
    });

    it('should display scores in the critique items', () => {
      render(
        <TextStatsPanel
          {...defaultProps}
          critiqueCategories={mockCritiqueCategories}
        />
      );

      expect(screen.getByText('4/10')).toBeInTheDocument();
      expect(screen.getByText('3/10')).toBeInTheDocument();
    });

    it('should expand critique item on click and show details', () => {
      render(
        <TextStatsPanel
          {...defaultProps}
          critiqueCategories={mockCritiqueCategories}
        />
      );

      // Click to expand "Word Variety" critique
      const wordVarietyItem = screen.getByText('Word Variety').closest('[role="button"]');
      expect(wordVarietyItem).toBeInTheDocument();
      fireEvent.click(wordVarietyItem!);

      // Now details should be visible
      expect(screen.getByText('Repetitive vocabulary')).toBeInTheDocument();
      expect(screen.getByText('Use more synonyms')).toBeInTheDocument();
    });

    it('should not render Critique Findings section when no critiqueCategories', () => {
      render(<TextStatsPanel {...defaultProps} />);

      expect(screen.queryByText('Critique Findings')).not.toBeInTheDocument();
    });

    it('should render Critique Findings section even when all scores >= 7', () => {
      const goodCritiques: CritiqueCategoryResult[] = [
        {
          id: 'crit-1',
          category: 'wordVariety',
          categoryLabel: 'Word Variety',
          score: 8,
          issues: [],
          examples: [],
          explanation: 'Good',
          suggestions: [],
          analyzedAt: new Date().toISOString(),
        },
      ];

      render(
        <TextStatsPanel
          {...defaultProps}
          critiqueCategories={goodCritiques}
        />
      );

      // Section should be shown with all categories (even good ones)
      expect(screen.getByText('Critique Findings')).toBeInTheDocument();
      expect(screen.getByText('Word Variety')).toBeInTheDocument();
    });

    it('should sort critiques by score (lowest first)', () => {
      render(
        <TextStatsPanel
          {...defaultProps}
          critiqueCategories={mockCritiqueCategories}
        />
      );

      const critiqueLabels = screen
        .getAllByRole('button')
        .filter(btn => btn.textContent?.includes('/10'))
        .map(btn => btn.textContent);

      // Logic Flow (score 3) should come before Word Variety (score 4)
      const logicFlowIndex = critiqueLabels.findIndex(t => t?.includes('Logic Flow'));
      const wordVarietyIndex = critiqueLabels.findIndex(t => t?.includes('Word Variety'));

      expect(logicFlowIndex).toBeLessThan(wordVarietyIndex);
    });
  });

  describe('phrase click handling', () => {
    const mockCritiqueWithExample: CritiqueCategoryResult[] = [
      {
        id: 'crit-1',
        category: 'wordVariety',
        categoryLabel: 'Word Variety',
        score: 4,
        issues: ['Repetitive'],
        examples: ['The word test is overused'],
        explanation: 'Needs improvement',
        suggestions: [],
        analyzedAt: new Date().toISOString(),
      },
    ];

    it('should call onPhraseClick when an example is clicked', () => {
      const onPhraseClick = vi.fn();
      render(
        <TextStatsPanel
          {...defaultProps}
          critiqueCategories={mockCritiqueWithExample}
          onPhraseClick={onPhraseClick}
        />
      );

      // First expand the critique item
      const critiqueItem = screen.getByText('Word Variety').closest('[role="button"]');
      fireEvent.click(critiqueItem!);

      // Then click the example
      const example = screen.getByText(/The word test is overused/);
      fireEvent.click(example);

      expect(onPhraseClick).toHaveBeenCalledWith('The word test is overused');
    });

    it('should toggle phrase off when clicking same example again', () => {
      const onPhraseClick = vi.fn();
      render(
        <TextStatsPanel
          {...defaultProps}
          critiqueCategories={mockCritiqueWithExample}
          activePhrase="The word test is overused"
          onPhraseClick={onPhraseClick}
        />
      );

      // First expand the critique item
      const critiqueItem = screen.getByText('Word Variety').closest('[role="button"]');
      fireEvent.click(critiqueItem!);

      // Click the active example
      const example = screen.getByText(/The word test is overused/);
      fireEvent.click(example);

      expect(onPhraseClick).toHaveBeenCalledWith(''); // Deselect
    });
  });

  describe('sentence length section', () => {
    it('should show warning for too long sentences', () => {
      render(<TextStatsPanel {...defaultProps} />);

      expect(screen.getByText(/2.*too long/)).toBeInTheDocument();
    });

    it('should show info for too short sentences', () => {
      render(<TextStatsPanel {...defaultProps} />);

      expect(screen.getByText(/1.*too short/)).toBeInTheDocument();
    });

    it('should show optimal message when no sentence issues', () => {
      const optimalStats = {
        ...defaultStats,
        sentenceLength: {
          tooLong: 0,
          tooShort: 0,
          total: 10,
          averageLength: 15,
        },
      };

      render(<TextStatsPanel {...defaultProps} stats={optimalStats} />);

      expect(screen.getByText('All sentences optimal')).toBeInTheDocument();
    });
  });
});
