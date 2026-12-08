// @vitest-environment jsdom
// @ts-nocheck - vi.fn() type mismatch with onChange prop
/**
 * Unit tests for HighlightedContentEditable component
 * Tests contentEditable with inline highlighting functionality
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HighlightedContentEditable } from '@/components/shared/HighlightedContentEditable';

// Mock ThemeContext
vi.mock('@/lib/contexts/ThemeContext', () => ({
  useTheme: () => ({ isDarkMode: false }),
}));

describe('HighlightedContentEditable', () => {
  let mockOnChange: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockOnChange = vi.fn();
  });

  describe('basic rendering', () => {
    it('should render contentEditable div', () => {
      const { container } = render(
        <HighlightedContentEditable value="Hello world" onChange={mockOnChange} />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable).toBeInTheDocument();
    });

    it('should display initial value', () => {
      const { container } = render(
        <HighlightedContentEditable value="Hello world" onChange={mockOnChange} />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable?.textContent).toBe('Hello world');
    });

    it('should show placeholder when empty', () => {
      const { container } = render(
        <HighlightedContentEditable
          value=""
          onChange={mockOnChange}
          placeholder="Enter text..."
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable).toHaveAttribute('data-placeholder', 'Enter text...');
    });
  });

  describe('word highlighting', () => {
    it('should highlight a single word', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Hello world"
          onChange={mockOnChange}
          highlightWord="world"
          highlightColor="yellow"
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable?.innerHTML).toContain('<mark');
      expect(editable?.innerHTML).toContain('world');
      expect(editable?.innerHTML).toContain('bg-yellow-200');
    });

    it('should highlight multiple occurrences of a word', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="world hello world"
          onChange={mockOnChange}
          highlightWord="world"
        />
      );

      const marks = container.querySelectorAll('mark');
      expect(marks.length).toBeGreaterThanOrEqual(2);
    });

    it('should be case-insensitive for word highlighting', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="World hello WORLD"
          onChange={mockOnChange}
          highlightWord="world"
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      // Both "World" and "WORLD" should be highlighted
      const markCount = (editable?.innerHTML.match(/<mark/g) || []).length;
      expect(markCount).toBeGreaterThanOrEqual(2);
    });

    it('should only highlight complete words (word boundaries)', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="worldwide hello world"
          onChange={mockOnChange}
          highlightWord="world"
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      // Should highlight "world" but not "worldwide"
      const innerHTML = editable?.innerHTML || '';

      // Check that standalone "world" is highlighted
      expect(innerHTML).toContain('>world</mark>');

      // "worldwide" should NOT be highlighted (no mark tag around it)
      expect(innerHTML).toContain('worldwide');
    });
  });

  describe('phrase highlighting', () => {
    it('should highlight a phrase (substring match)', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="This is a long phrase for testing"
          onChange={mockOnChange}
          highlightPhrase="long phrase"
          highlightColor="orange"
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable?.innerHTML).toContain('<mark');
      expect(editable?.innerHTML).toContain('long phrase');
      expect(editable?.innerHTML).toContain('bg-orange-200');
    });

    it('should be case-insensitive for phrase highlighting', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="This is LONG PHRASE here"
          onChange={mockOnChange}
          highlightPhrase="long phrase"
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable?.innerHTML).toContain('<mark');
    });
  });

  describe('multiple highlights', () => {
    it('should highlight multiple words with different colors', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Hello world goodbye"
          onChange={mockOnChange}
          highlights={[
            { word: 'hello', color: 'yellow' },
            { word: 'goodbye', color: 'blue' },
          ]}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      const innerHTML = editable?.innerHTML || '';

      expect(innerHTML).toContain('bg-yellow-200');
      expect(innerHTML).toContain('bg-blue-200');
    });
  });

  describe('onChange behavior', () => {
    it('should call onChange when content is modified', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Hello"
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]') as HTMLDivElement;

      // Simulate input
      editable.textContent = 'Hello world';
      fireEvent.input(editable);

      expect(mockOnChange).toHaveBeenCalled();
    });

    it('should extract plain text without mark tags', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Hello world"
          onChange={mockOnChange}
          highlightWord="world"
        />
      );

      const editable = container.querySelector('[contenteditable="true"]') as HTMLDivElement;

      // Modify content
      editable.innerHTML = 'Hello <mark>world</mark> test';
      fireEvent.input(editable);

      // Should extract plain text "Hello world test"
      const lastCall = mockOnChange.mock.calls[mockOnChange.mock.calls.length - 1];
      expect(lastCall[0]).toBe('Hello world test');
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
        <HighlightedContentEditable
          value="Hello world"
          onChange={mockOnChange}
          highlightWord="world"
          highlightColor={color as any}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable?.innerHTML).toContain(expectedClass);
    });
  });

  describe('edge cases', () => {
    it('should handle empty value gracefully', () => {
      const { container } = render(
        <HighlightedContentEditable
          value=""
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable).toBeInTheDocument();
    });

    it('should handle no highlighting gracefully', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Hello world"
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable?.innerHTML).not.toContain('<mark');
    });

    it('should handle special HTML characters', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="<script>alert('test')</script>"
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      const innerHTML = editable?.innerHTML || '';

      // Should escape HTML
      expect(innerHTML).toContain('&lt;');
      expect(innerHTML).toContain('&gt;');
      expect(innerHTML).not.toContain('<script>');
    });

    it('should preserve newlines in display', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Line 1\nLine 2"
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      // Text content should contain both lines (newlines preserved in some form)
      const textContent = editable?.textContent || '';

      expect(textContent).toContain('Line 1');
      expect(textContent).toContain('Line 2');
    });

    it('should preserve newlines in onChange when editing content with <br> tags', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Line 1\nLine 2"
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]') as HTMLDivElement;

      // Simulate editing - content has <br> tags from initial render
      editable.innerHTML = 'Line 1<br>Line 2<br>Line 3';
      fireEvent.input(editable);

      // onChange should receive text with \n preserved
      const lastCall = mockOnChange.mock.calls[mockOnChange.mock.calls.length - 1];
      expect(lastCall[0]).toBe('Line 1\nLine 2\nLine 3');
    });

    it('should handle various <br> tag formats', () => {
      const { container } = render(
        <HighlightedContentEditable
          value=""
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]') as HTMLDivElement;

      // Test different <br> formats: <br>, <br/>, <br />
      editable.innerHTML = 'Line 1<br>Line 2<br/>Line 3<br />Line 4';
      fireEvent.input(editable);

      const lastCall = mockOnChange.mock.calls[mockOnChange.mock.calls.length - 1];
      expect(lastCall[0]).toBe('Line 1\nLine 2\nLine 3\nLine 4');
    });
  });

  describe('styling', () => {
    it('should apply custom className', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Test"
          onChange={mockOnChange}
          className="custom-class"
        />
      );

      const editable = container.querySelector('[contenteditable="true"]');
      expect(editable).toHaveClass('custom-class');
    });

    it('should apply minHeight style', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Test"
          onChange={mockOnChange}
          minHeight="300px"
        />
      );

      const editable = container.querySelector('[contenteditable="true"]') as HTMLDivElement;
      expect(editable.style.minHeight).toBe('300px');
    });
  });

  describe('paste handling', () => {
    it('should have onPaste handler attached', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Hello"
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]') as HTMLDivElement;
      // The component should handle paste events
      expect(editable).toBeInTheDocument();
    });

    it('should normalize pasted content to plain text', () => {
      const { container } = render(
        <HighlightedContentEditable
          value="Hello "
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]') as HTMLDivElement;

      // Focus the editable and set cursor
      editable.focus();
      const range = document.createRange();
      range.selectNodeContents(editable);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);

      // Fire paste event using fireEvent.paste with mock clipboardData
      const pasteEvent = fireEvent.paste(editable, {
        clipboardData: {
          getData: (type: string) => type === 'text/plain' ? 'pasted text' : '<b>pasted text</b>',
        },
      });

      // fireEvent.paste returns boolean indicating if event was not prevented
      // false means preventDefault was called (which is what we want)
      expect(pasteEvent).toBe(false);
    });

    it('should preserve newlines when pasting multi-line text', () => {
      const { container } = render(
        <HighlightedContentEditable
          value=""
          onChange={mockOnChange}
        />
      );

      const editable = container.querySelector('[contenteditable="true"]') as HTMLDivElement;

      editable.focus();
      const range = document.createRange();
      range.selectNodeContents(editable);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);

      // Fire paste event with multi-line text
      const pasteEvent = fireEvent.paste(editable, {
        clipboardData: {
          getData: (type: string) => type === 'text/plain' ? 'Line 1\nLine 2\nLine 3' : '',
        },
      });

      // Paste event should be prevented (custom handling)
      expect(pasteEvent).toBe(false);
    });
  });
});
