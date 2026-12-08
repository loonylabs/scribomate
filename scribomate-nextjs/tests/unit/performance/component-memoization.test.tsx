// @vitest-environment jsdom
// tests/unit/performance/component-memoization.test.tsx
/**
 * Tests to verify React.memo is correctly applied to performance-critical components
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Import components to verify they're properly memoized
import { Button } from '@/components/design-system/Button';
import { IconButton } from '@/components/design-system/IconButton';
import { Tag } from '@/components/design-system/Tag';
import { StepIndicator } from '@/components/shared/panels/StepIndicator';
import { MarkdownRenderer } from '@/components/shared/MarkdownRenderer';

describe('Component Memoization Tests', () => {
  describe('Button Component', () => {
    it('renders correctly with React.memo', () => {
      render(<Button>Test Button</Button>);
      expect(screen.getByRole('button')).toBeInTheDocument();
      expect(screen.getByText('Test Button')).toBeInTheDocument();
    });

    it('applies correct variant styles', () => {
      const { rerender } = render(<Button variant="cta">CTA Button</Button>);
      expect(screen.getByRole('button')).toHaveClass('bg-cta');

      rerender(<Button variant="danger">Danger Button</Button>);
      expect(screen.getByRole('button')).toHaveClass('text-danger');
    });

    it('shows loading state correctly', () => {
      render(<Button isLoading>Loading</Button>);
      const button = screen.getByRole('button');
      expect(button).toBeDisabled();
      expect(screen.getByText('Loading...')).toBeInTheDocument();
    });
  });

  describe('IconButton Component', () => {
    it('renders correctly with React.memo', () => {
      render(
        <IconButton aria-label="Test Icon">
          <span>Icon</span>
        </IconButton>
      );
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    it('applies outline style mode by default', () => {
      render(
        <IconButton aria-label="Test">
          <span>Icon</span>
        </IconButton>
      );
      expect(screen.getByRole('button')).toHaveClass('bg-highlight');
    });

    it('applies tinted style mode when specified', () => {
      render(
        <IconButton styleMode="tinted" variant="primary" aria-label="Test">
          <span>Icon</span>
        </IconButton>
      );
      expect(screen.getByRole('button')).toHaveClass('bg-primary/20');
    });
  });

  describe('Tag Component', () => {
    it('renders correctly with React.memo', () => {
      render(<Tag>Test Tag</Tag>);
      expect(screen.getByText('Test Tag')).toBeInTheDocument();
    });

    it('applies variant styles correctly', () => {
      render(<Tag variant="success">Success Tag</Tag>);
      const tag = screen.getByText('Success Tag');
      expect(tag).toHaveClass('bg-green-100');
    });

    it('renders remove button when onRemove is provided', () => {
      const onRemove = vi.fn();
      render(<Tag onRemove={onRemove}>Removable Tag</Tag>);
      expect(screen.getByLabelText('Remove tag')).toBeInTheDocument();
    });
  });

  describe('StepIndicator Component', () => {
    it('renders correctly with React.memo', () => {
      render(<StepIndicator stepNumber={1} isComplete={false} />);
      expect(screen.getByText('1')).toBeInTheDocument();
    });

    it('shows complete state correctly', () => {
      render(<StepIndicator stepNumber={1} isComplete={true} />);
      // The number is inside a div with bg-emerald-500; parent of text is that inner div
      const numberEl = screen.getByText('1');
      // The direct parent div has the bg-emerald-500 class
      const innerDiv = numberEl.closest('div.flex');
      expect(innerDiv).toHaveClass('bg-emerald-500');
    });

    it('shows active state with animation', () => {
      const { container } = render(
        <StepIndicator stepNumber={1} isComplete={false} isActive={true} />
      );
      const ring = container.querySelector('.animate-pulse-ring');
      expect(ring).toBeInTheDocument();
    });
  });

  describe('MarkdownRenderer Component', () => {
    it('renders correctly with React.memo', () => {
      render(<MarkdownRenderer content="**Bold text**" />);
      expect(screen.getByText('Bold text')).toBeInTheDocument();
    });

    it('renders headings correctly', () => {
      render(<MarkdownRenderer content="# Heading 1" />);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Heading 1');
    });

    it('renders inline code correctly', () => {
      render(<MarkdownRenderer content="Some `code` here" />);
      const code = screen.getByText('code');
      expect(code.tagName).toBe('CODE');
    });

    it('applies variant styles correctly', () => {
      const { container } = render(
        <MarkdownRenderer content="Test content" variant="chat" />
      );
      // Chat variant should have font-serif class applied to paragraphs
      const paragraph = container.querySelector('p');
      expect(paragraph).toHaveClass('font-serif');
    });

    it('memoizes parsed content (performance test)', () => {
      const content = '**Bold** and *italic*';
      const { rerender } = render(
        <MarkdownRenderer content={content} variant="default" />
      );

      // Re-render with same props - should not re-parse
      rerender(<MarkdownRenderer content={content} variant="default" />);

      // Verify content is still rendered correctly
      expect(screen.getByText('Bold')).toBeInTheDocument();
      expect(screen.getByText('italic')).toBeInTheDocument();
    });
  });

  /**
   * The list below used to sit inside an `it()` that asserted
   * `expect(true).toBe(true)` — a comment wearing a test's clothes. The claim it
   * makes is mechanical, so it is now asserted: a component wrapped in
   * React.memo carries the `react.memo` element type, and losing the wrapper
   * during a refactor is exactly the silent regression this file exists for.
   *
   * Note this is the only check here that looks at memoization at all. The
   * `renders correctly with React.memo` cases above render the component and
   * assert on its output; they would pass just as well without the wrapper.
   */
  describe('Memoization is actually applied', () => {
    const MEMO = Symbol.for('react.memo');

    it('the check discriminates — a bare component does not carry the marker', () => {
      // Without this, the five assertions below would look equally green if
      // `$$typeof` were undefined on every component and MEMO never matched.
      const Bare = () => null;
      expect((Bare as unknown as { $$typeof?: symbol }).$$typeof).toBeUndefined();
      expect(React.memo(Bare).$$typeof).toBe(MEMO);
    });

    it.each([
      ['Button', Button],
      ['IconButton', IconButton],
      ['Tag', Tag],
      ['StepIndicator', StepIndicator],
      ['MarkdownRenderer', MarkdownRenderer],
    ])('%s is wrapped in React.memo', (name, Component) => {
      expect(
        (Component as unknown as { $$typeof?: symbol }).$$typeof,
        `${name} lost its React.memo wrapper`,
      ).toBe(MEMO);
    });

    /*
     * Why these five, kept as notes rather than as a test:
     *
     * 1. Button — used ~100+ times across the app; props are mostly primitives
     *    (variant, size, disabled), so memo prevents re-render on parent state.
     * 2. IconButton — ~50+ times in headers and panels, same reasoning.
     * 3. Tag — tag collections run 5-20 per list; stops cascade re-renders.
     * 4. StepIndicator — 5-8 per wizard page, all props primitive.
     * 5. MarkdownRenderer — holds a useMemo over parseMarkdown(); memo keeps
     *    the markdown from being re-parsed on every render.
     *
     * EntityCard belongs to this group by the same argument (useMemo over
     * title/description extraction, critical for list scrolling) but is absent
     * from the assertion above: it needs a fixture this file does not build.
     * Naming it here is the honest version — it is unguarded, not covered.
     *
     * The counts are the original author's estimates, never measured.
     */
  });
});
