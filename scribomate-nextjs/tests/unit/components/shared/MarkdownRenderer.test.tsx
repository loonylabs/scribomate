// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MarkdownRenderer } from '@/components/shared/MarkdownRenderer';
import React from 'react';

describe('MarkdownRenderer', () => {
  describe('Default Variant', () => {
    it('should render plain text', () => {
      render(<MarkdownRenderer content="Hello World" />);
      expect(screen.getByText('Hello World')).toBeInTheDocument();
    });

    it('should render bold text with **', () => {
      render(<MarkdownRenderer content="This is **bold** text" />);
      const boldText = screen.getByText('bold');
      expect(boldText).toHaveClass('font-semibold');
      expect(boldText).toHaveClass('text-text-primary');
    });

    it('should render italic text with *', () => {
      render(<MarkdownRenderer content="This is *italic* text" />);
      const italicText = screen.getByText('italic');
      expect(italicText).toHaveClass('italic');
      expect(italicText).toHaveClass('text-text-secondary');
    });

    it('should render inline code with backticks', () => {
      render(<MarkdownRenderer content="Use `code` here" />);
      const codeText = screen.getByText('code');
      expect(codeText.tagName.toLowerCase()).toBe('code');
      expect(codeText).toHaveClass('font-mono');
      expect(codeText).toHaveClass('bg-highlight');
    });

    it('should render links', () => {
      render(<MarkdownRenderer content="Visit [Google](https://google.com)" />);
      const link = screen.getByRole('link', { name: 'Google' });
      expect(link).toHaveAttribute('href', 'https://google.com');
      expect(link).toHaveAttribute('target', '_blank');
    });

    it('should render headings', () => {
      render(<MarkdownRenderer content="# Heading 1" />);
      const heading = screen.getByRole('heading', { level: 1 });
      expect(heading).toHaveTextContent('Heading 1');
    });

    it('should render H2 headings', () => {
      render(<MarkdownRenderer content="## Heading 2" />);
      const heading = screen.getByRole('heading', { level: 2 });
      expect(heading).toHaveTextContent('Heading 2');
    });

    it('should render H3 headings', () => {
      render(<MarkdownRenderer content="### Heading 3" />);
      const heading = screen.getByRole('heading', { level: 3 });
      expect(heading).toHaveTextContent('Heading 3');
    });

    it('should render list items', () => {
      // Use actual newlines, not escaped \n
      const content = `- Item 1
- Item 2`;
      render(<MarkdownRenderer content={content} />);
      expect(screen.getByText('Item 1')).toBeInTheDocument();
      expect(screen.getByText('Item 2')).toBeInTheDocument();
    });

    it('should render blockquotes', () => {
      render(<MarkdownRenderer content="> This is a quote" />);
      expect(screen.getByText('This is a quote')).toBeInTheDocument();
    });

    it('should render code blocks', () => {
      // Use actual newlines, not escaped \n
      const content = `\`\`\`
const x = 1;
\`\`\``;
      render(<MarkdownRenderer content={content} />);
      expect(screen.getByText('const x = 1;')).toBeInTheDocument();
    });
  });

  describe('Light Variant (for dark backgrounds)', () => {
    it('should render bold text with white color', () => {
      render(<MarkdownRenderer content="This is **bold** text" variant="light" />);
      const boldText = screen.getByText('bold');
      expect(boldText).toHaveClass('font-semibold');
      expect(boldText).toHaveClass('text-white');
    });

    it('should render italic text with white/opacity color', () => {
      render(<MarkdownRenderer content="This is *italic* text" variant="light" />);
      const italicText = screen.getByText('italic');
      expect(italicText).toHaveClass('italic');
      expect(italicText).toHaveClass('text-white/90');
    });

    it('should render inline code with semi-transparent white background', () => {
      render(<MarkdownRenderer content="Use `code` here" variant="light" />);
      const codeText = screen.getByText('code');
      expect(codeText).toHaveClass('bg-white/20');
      expect(codeText).toHaveClass('text-white');
    });

    it('should render links with white color', () => {
      render(<MarkdownRenderer content="Visit [Link](https://example.com)" variant="light" />);
      const link = screen.getByRole('link', { name: 'Link' });
      expect(link).toHaveClass('text-white');
    });

    it('should render headings with white text', () => {
      render(<MarkdownRenderer content="# Heading" variant="light" />);
      const heading = screen.getByRole('heading', { level: 1 });
      expect(heading).toHaveClass('text-white');
    });
  });

  describe('Chat Variant (for AI messages)', () => {
    it('should apply font-serif to paragraphs', () => {
      render(<MarkdownRenderer content="Hello World" variant="chat" />);
      // The text is rendered inside a span, but the parent <p> has the font-serif class
      const textSpan = screen.getByText('Hello World');
      const paragraph = textSpan.closest('p');
      expect(paragraph).toHaveClass('font-serif');
      expect(paragraph).toHaveClass('font-light');
    });

    it('should use smaller text size for chat', () => {
      render(<MarkdownRenderer content="Hello World" variant="chat" />);
      // The text is rendered inside a span, but the parent <p> has the size classes
      const textSpan = screen.getByText('Hello World');
      const paragraph = textSpan.closest('p');
      expect(paragraph).toHaveClass('text-sm');
      expect(paragraph).toHaveClass('leading-relaxed');
    });

    it('should use smaller headings for chat', () => {
      render(<MarkdownRenderer content="# Heading" variant="chat" />);
      const heading = screen.getByRole('heading', { level: 1 });
      // Chat variant uses smaller heading sizes
      expect(heading).toHaveClass('text-lg');
    });

    it('should render bold text with standard semantic colors', () => {
      render(<MarkdownRenderer content="This is **bold** text" variant="chat" />);
      const boldText = screen.getByText('bold');
      expect(boldText).toHaveClass('font-semibold');
      expect(boldText).toHaveClass('text-text-primary');
    });
  });

  describe('Complex Content', () => {
    it('should handle multiple markdown elements in one line', () => {
      render(<MarkdownRenderer content="This is **bold** and *italic* and `code`" />);
      expect(screen.getByText('bold')).toHaveClass('font-semibold');
      expect(screen.getByText('italic')).toHaveClass('italic');
      expect(screen.getByText('code')).toHaveClass('font-mono');
    });

    it('should handle multiline content', () => {
      const content = `# Title

First paragraph with **bold**.

- List item 1
- List item 2

> A quote here`;

      render(<MarkdownRenderer content={content} />);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Title');
      expect(screen.getByText('bold')).toHaveClass('font-semibold');
      expect(screen.getByText('List item 1')).toBeInTheDocument();
      expect(screen.getByText('A quote here')).toBeInTheDocument();
    });

    it('should handle horizontal rules', () => {
      // Use actual newlines
      const content = `Above
---
Below`;
      render(<MarkdownRenderer content={content} />);
      expect(screen.getByRole('separator')).toBeInTheDocument();
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty content gracefully', () => {
      const { container } = render(<MarkdownRenderer content="" />);
      // Empty content produces a spacer div (expected behavior)
      expect(container.firstChild).toBeInTheDocument();
    });

    it('should handle content with only whitespace', () => {
      render(<MarkdownRenderer content="   " />);
      // Should not throw
    });

    it('should apply custom className', () => {
      const { container } = render(
        <MarkdownRenderer content="Test" className="custom-class" />
      );
      expect(container.firstChild).toHaveClass('custom-class');
    });
  });
});
