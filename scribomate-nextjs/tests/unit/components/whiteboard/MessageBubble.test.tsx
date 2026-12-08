// @vitest-environment jsdom
// @ts-nocheck - ConversationMessage timestamp type mismatch
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MessageBubble } from '@/components/whiteboard/MessageBubble';
import React from 'react';

// Mock translation with i18n.language for date formatting
vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string, def: string) => def,
    i18n: { language: 'en' },
  }),
}));

describe('MessageBubble', () => {
  describe('AI Messages (variant="chat")', () => {
    it('should apply font-serif to AI message content', () => {
      const message = {
        role: 'assistant' as const,
        content: 'Hello, I am AI.',
        timestamp: Date.now(),
        id: '1',
      };

      render(<MessageBubble message={message} />);

      // Find the text (rendered inside a span by MarkdownRenderer)
      const textSpan = screen.getByText('Hello, I am AI.');

      // The parent <p> element has font-serif class via MarkdownRenderer's chat variant
      const paragraph = textSpan.closest('p');
      expect(paragraph).toHaveClass('font-serif');
    });

    it('should render markdown bold text in AI messages', () => {
      const message = {
        role: 'assistant' as const,
        content: 'This is **bold** text.',
        timestamp: Date.now(),
        id: '3',
      };

      render(<MessageBubble message={message} />);

      // Bold text should be rendered as a span with font-semibold
      const boldText = screen.getByText('bold');
      expect(boldText).toHaveClass('font-semibold');
    });

    it('should render markdown italic text in AI messages', () => {
      const message = {
        role: 'assistant' as const,
        content: 'This is *italic* text.',
        timestamp: Date.now(),
        id: '4',
      };

      render(<MessageBubble message={message} />);

      // Italic text should have italic class
      const italicText = screen.getByText('italic');
      expect(italicText).toHaveClass('italic');
    });

    it('should render inline code in AI messages', () => {
      const message = {
        role: 'assistant' as const,
        content: 'Use `console.log` for debugging.',
        timestamp: Date.now(),
        id: '5',
      };

      render(<MessageBubble message={message} />);

      // Inline code should be rendered in a code tag with font-mono
      const codeText = screen.getByText('console.log');
      expect(codeText.tagName.toLowerCase()).toBe('code');
      expect(codeText).toHaveClass('font-mono');
    });
  });

  describe('User Messages (variant="light")', () => {
    it('should NOT apply font-serif to User message content', () => {
      const message = {
        role: 'user' as const,
        content: 'Hello, I am User.',
        timestamp: Date.now(),
        id: '2',
      };

      render(<MessageBubble message={message} />);

      const content = screen.getByText('Hello, I am User.');

      // User messages use variant="light" which doesn't have font-serif
      expect(content).not.toHaveClass('font-serif');
    });

    it('should render markdown bold text with white color in User messages', () => {
      const message = {
        role: 'user' as const,
        content: 'This is **bold** text.',
        timestamp: Date.now(),
        id: '6',
      };

      render(<MessageBubble message={message} />);

      // Bold text in light variant should have text-white
      const boldText = screen.getByText('bold');
      expect(boldText).toHaveClass('font-semibold');
      expect(boldText).toHaveClass('text-white');
    });
  });

  describe('Message Structure', () => {
    it('should show correct role label for AI messages', () => {
      const message = {
        role: 'assistant' as const,
        content: 'Test message',
        timestamp: Date.now(),
        id: '7',
      };

      render(<MessageBubble message={message} />);

      // Check for AI label
      expect(screen.getByText('Scribo AI')).toBeInTheDocument();
    });

    it('should show correct role label for User messages', () => {
      const message = {
        role: 'user' as const,
        content: 'Test message',
        timestamp: Date.now(),
        id: '8',
      };

      render(<MessageBubble message={message} />);

      // Check for User label
      expect(screen.getByText('Du')).toBeInTheDocument();
    });

    it('should display timestamp', () => {
      const timestamp = new Date('2024-01-15T14:30:00').getTime();
      const message = {
        role: 'assistant' as const,
        content: 'Test message',
        timestamp,
        id: '9',
      };

      render(<MessageBubble message={message} />);

      // Timestamp should be displayed in HH:MM format
      expect(screen.getByText(/\d{2}:\d{2}/)).toBeInTheDocument();
    });
  });
});
