// @vitest-environment jsdom
/**
 * Unit tests for HighlightedText component
 * Tests word and phrase highlighting functionality
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HighlightedText } from '@/components/shared/HighlightedText';

// Mock ThemeContext
vi.mock('@/lib/contexts/ThemeContext', () => ({
  useTheme: () => ({ isDarkMode: false }),
}));

describe('HighlightedText', () => {
  describe('basic rendering', () => {
    it('should render plain text when no highlighting is specified', () => {
      render(<HighlightedText text="Hello world" />);
      expect(screen.getByText('Hello world')).toBeInTheDocument();
    });

    it('should preserve whitespace by default', () => {
      const { container } = render(<HighlightedText text="Hello\nworld" />);
      const textElement = container.querySelector('p');
      expect(textElement).toHaveClass('whitespace-pre-wrap');
    });
  });

  describe('word highlighting', () => {
    it('should highlight a single word', () => {
      const { container } = render(
        <HighlightedText
          text="Hello world"
          highlightWord="world"
          highlightColor="yellow"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(1);
      expect(marks[0]).toHaveTextContent('world');
      expect(marks[0]).toHaveClass('bg-yellow-200');
    });

    it('should highlight multiple occurrences of a word', () => {
      const { container } = render(
        <HighlightedText
          text="world hello world"
          highlightWord="world"
          highlightColor="yellow"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(2);
    });

    it('should be case-insensitive for word highlighting', () => {
      const { container } = render(
        <HighlightedText
          text="World hello WORLD"
          highlightWord="world"
          highlightColor="yellow"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(2);
    });

    it('should only highlight complete words (word boundaries)', () => {
      const { container } = render(
        <HighlightedText
          text="worldwide hello world"
          highlightWord="world"
          highlightColor="yellow"
        />
      );

      // Should only highlight "world" not "worldwide"
      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(1);
    });
  });

  describe('phrase highlighting', () => {
    it('should highlight a phrase (substring match)', () => {
      const { container } = render(
        <HighlightedText
          text="This is a long phrase for testing"
          highlightPhrase="long phrase"
          highlightColor="orange"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(1);
      expect(marks[0]).toHaveTextContent('long phrase');
      expect(marks[0]).toHaveClass('bg-orange-200');
    });

    it('should highlight phrase without word boundaries', () => {
      const { container } = render(
        <HighlightedText
          text="The worldwide phenomenon"
          highlightPhrase="worldwide"
          highlightColor="orange"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(1);
    });

    it('should be case-insensitive for phrase highlighting', () => {
      const { container } = render(
        <HighlightedText
          text="This is LONG PHRASE here"
          highlightPhrase="long phrase"
          highlightColor="orange"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(1);
    });

    it('should highlight multiple occurrences of a phrase', () => {
      const { container } = render(
        <HighlightedText
          text="test phrase here and test phrase there"
          highlightPhrase="test phrase"
          highlightColor="orange"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(2);
    });
  });

  describe('highlight colors', () => {
    it.each([
      ['yellow', 'bg-yellow-200'],
      ['red', 'bg-red-200'],
      ['blue', 'bg-blue-200'],
      ['green', 'bg-green-200'],
      ['orange', 'bg-orange-200'],
    ])('should apply %s highlight color correctly', (color, expectedClass) => {
      const { container } = render(
        <HighlightedText
          text="Hello world"
          highlightWord="world"
          highlightColor={color as any}
        />
      );

      const mark = container.querySelector('mark');
      expect(mark).toHaveClass(expectedClass);
    });
  });

  describe('multiple highlights', () => {
    it('should highlight multiple words with different colors', () => {
      const { container } = render(
        <HighlightedText
          text="Hello world goodbye"
          highlights={[
            { word: 'hello', color: 'yellow' },
            { word: 'goodbye', color: 'blue' },
          ]}
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(2);

      const helloMark = Array.from(marks).find(m => m.textContent === 'Hello');
      const goodbyeMark = Array.from(marks).find(m => m.textContent === 'goodbye');

      expect(helloMark).toHaveClass('bg-yellow-200');
      expect(goodbyeMark).toHaveClass('bg-blue-200');
    });
  });

  describe('priority order', () => {
    it('should prioritize multiple highlights over phrase over word', () => {
      // When highlights array is provided, it should take precedence
      const { container } = render(
        <HighlightedText
          text="Hello world"
          highlightWord="hello"
          highlightPhrase="world"
          highlights={[
            { word: 'world', color: 'blue' },
          ]}
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(1);
      expect(marks[0]).toHaveClass('bg-blue-200'); // from highlights array
    });

    it('should prioritize phrase over word when both provided', () => {
      const { container } = render(
        <HighlightedText
          text="Hello world"
          highlightWord="hello"
          highlightPhrase="world"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(1);
      expect(marks[0]).toHaveTextContent('world'); // phrase takes precedence
    });
  });

  describe('edge cases', () => {
    it('should handle empty text gracefully', () => {
      const { container } = render(
        <HighlightedText text="" highlightWord="test" />
      );
      const p = container.querySelector('p');
      expect(p).toBeInTheDocument();
    });

    it('should handle empty highlight word gracefully', () => {
      render(<HighlightedText text="Hello world" highlightWord="" />);
      expect(screen.getByText('Hello world')).toBeInTheDocument();
    });

    it('should handle empty highlight phrase gracefully', () => {
      render(<HighlightedText text="Hello world" highlightPhrase="" />);
      expect(screen.getByText('Hello world')).toBeInTheDocument();
    });

    it('should handle non-matching highlight word', () => {
      const { container } = render(
        <HighlightedText text="Hello world" highlightWord="foo" />
      );
      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(0);
    });

    it('should handle non-matching highlight phrase', () => {
      const { container } = render(
        <HighlightedText text="Hello world" highlightPhrase="foo bar" />
      );
      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(0);
    });
  });

  describe('variant prop', () => {
    it('should apply padding and rounded corners with default variant', () => {
      const { container } = render(
        <HighlightedText
          text="Hello world"
          highlightWord="world"
          variant="default"
        />
      );

      const mark = container.querySelector('mark');
      expect(mark).toHaveClass('rounded');
      expect(mark).toHaveClass('px-0.5');
    });

    it('should apply padding and rounded corners when variant is not specified (default)', () => {
      const { container } = render(
        <HighlightedText
          text="Hello world"
          highlightWord="world"
        />
      );

      const mark = container.querySelector('mark');
      expect(mark).toHaveClass('rounded');
      expect(mark).toHaveClass('px-0.5');
    });

    it('should NOT apply padding and rounded corners with overlay variant', () => {
      const { container } = render(
        <HighlightedText
          text="Hello world"
          highlightWord="world"
          variant="overlay"
        />
      );

      const mark = container.querySelector('mark');
      expect(mark).not.toHaveClass('rounded');
      expect(mark).not.toHaveClass('px-0.5');
      // Should still have transition for smooth color changes
      expect(mark).toHaveClass('transition-colors');
    });

    it('should maintain highlight color with overlay variant', () => {
      const { container } = render(
        <HighlightedText
          text="Hello world"
          highlightWord="world"
          highlightColor="blue"
          variant="overlay"
        />
      );

      const mark = container.querySelector('mark');
      expect(mark).toHaveClass('bg-blue-200');
    });

    it('should work with phrase highlighting in overlay variant', () => {
      const { container } = render(
        <HighlightedText
          text="This is a test phrase here"
          highlightPhrase="test phrase"
          variant="overlay"
        />
      );

      const mark = container.querySelector('mark');
      expect(mark).not.toHaveClass('rounded');
      expect(mark).not.toHaveClass('px-0.5');
      expect(mark).toHaveTextContent('test phrase');
    });

    it('should work with multiple highlights in overlay variant', () => {
      const { container } = render(
        <HighlightedText
          text="Hello world goodbye"
          highlights={[
            { word: 'hello', color: 'yellow' },
            { word: 'goodbye', color: 'blue' },
          ]}
          variant="overlay"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks).toHaveLength(2);

      marks.forEach(mark => {
        expect(mark).not.toHaveClass('rounded');
        expect(mark).not.toHaveClass('px-0.5');
      });
    });
  });
});
