// @vitest-environment jsdom
/**
 * TextOverlaySection — Progressive Unlock Tests (TI03)
 *
 * Verifies the disabled-state logic on the title/subtitle suggest buttons:
 *   - Title-Suggest disabled until thumbnailContext exists
 *   - Subtitle-Suggest disabled until titleText is non-empty
 *   - Story-analyze button is replaced by the context panel once present
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { TextOverlaySection } from '@/components/shared/ExportStudio/thumbnail/sections/TextOverlaySection';
import type { ThumbnailTextConfig } from '@/types/series.types';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, def: string) => def,
  }),
}));

vi.mock('@/components/shared/RichTooltip', () => ({
  RichTooltip: ({ children, content }: { children: React.ReactNode; content: string }) => (
    <span data-tooltip={content}>{children}</span>
  ),
}));

vi.mock('@/components/design-system/Button', () => ({
  Button: ({ children, onClick, disabled, ...rest }: any) => (
    <button onClick={onClick} disabled={disabled} {...rest}>
      {children}
    </button>
  ),
}));

vi.mock('@/components/shared/ExportStudio/ThumbnailTextControls', () => ({
  ThumbnailTextControls: () => <div data-testid="text-controls" />,
}));

vi.mock('@/components/shared/ExportStudio/thumbnail/SectionFrame', () => ({
  SectionFrame: ({ children, title }: any) => (
    <section data-section={title}>{children}</section>
  ),
}));

const TEXT_CONFIG: ThumbnailTextConfig = {
  position: 'bottom-center',
  titleColor: '#FFF',
  subtitleColor: '#CCC',
  size: 128,
  background: { enabled: true, color: '#000' },
};

function buildProps(overrides: Partial<React.ComponentProps<typeof TextOverlaySection>> = {}) {
  return {
    mode: 'generate' as const,
    isBusy: false,
    isGenerating: false,

    titleText: '',
    onChangeTitleText: vi.fn(),
    isSuggestingTitle: false,
    onSuggestTitle: vi.fn(),
    titleSuggestions: [],
    onClearTitleSuggestions: vi.fn(),

    subtitleText: '',
    onChangeSubtitleText: vi.fn(),
    isSuggestingSubtitle: false,
    onSuggestSubtitle: vi.fn(),
    subtitleSuggestions: [],
    onClearSubtitleSuggestions: vi.fn(),

    textConfig: TEXT_CONFIG,
    onChangeTextConfig: vi.fn(),

    isExtractingContext: false,
    hasContext: false,
    onExtractContext: vi.fn(),
    contextPanel: undefined,

    ...overrides,
  };
}

function getSuggestButtons(container: HTMLElement) {
  // Title + Subtitle suggest buttons are inside RichTooltip wrappers — find by role + tooltip
  const tooltipSpans = container.querySelectorAll<HTMLElement>('[data-tooltip]');
  return Array.from(tooltipSpans).map((span) => ({
    tooltip: span.getAttribute('data-tooltip')!,
    button: span.querySelector('button')!,
  }));
}

describe('TextOverlaySection — Progressive Unlock (TI03)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Story-analyze button', () => {
    it('renders the analyze button when no context is present', () => {
      render(<TextOverlaySection {...buildProps()} />);
      expect(screen.getByText('Analyze story')).toBeInTheDocument();
    });

    it('hides the analyze button and renders the context panel when present', () => {
      const panel = <div data-testid="context-panel">panel</div>;
      render(<TextOverlaySection {...buildProps({ hasContext: true, contextPanel: panel })} />);
      expect(screen.queryByText('Analyze story')).not.toBeInTheDocument();
      expect(screen.getByTestId('context-panel')).toBeInTheDocument();
    });

    it('triggers onExtractContext when clicked', () => {
      const onExtractContext = vi.fn();
      render(<TextOverlaySection {...buildProps({ onExtractContext })} />);
      fireEvent.click(screen.getByText('Analyze story'));
      expect(onExtractContext).toHaveBeenCalledTimes(1);
    });

    it('disables the analyze button while extraction is in flight', () => {
      render(<TextOverlaySection {...buildProps({ isExtractingContext: true })} />);
      const btn = screen.getByText('Analyze story').closest('button')!;
      expect(btn).toBeDisabled();
    });
  });

  describe('Title-suggest button progressive unlock', () => {
    it('is disabled when no thumbnailContext is present', () => {
      const { container } = render(<TextOverlaySection {...buildProps({ hasContext: false })} />);
      const titleBtn = getSuggestButtons(container).find((b) =>
        b.tooltip.toLowerCase().includes('analyze the story first'),
      );
      expect(titleBtn).toBeDefined();
      expect(titleBtn!.button).toBeDisabled();
    });

    it('is enabled once thumbnailContext is provided', () => {
      const { container } = render(<TextOverlaySection {...buildProps({ hasContext: true })} />);
      const titleBtn = getSuggestButtons(container).find((b) => b.tooltip === 'AI Suggest');
      expect(titleBtn).toBeDefined();
      expect(titleBtn!.button).not.toBeDisabled();
    });

    it('shows the analyze-first tooltip when no context is set', () => {
      const { container } = render(<TextOverlaySection {...buildProps({ hasContext: false })} />);
      const titleBtn = getSuggestButtons(container)[0];
      expect(titleBtn.tooltip).toBe('Analyze the story first');
    });
  });

  describe('Subtitle-suggest button progressive unlock', () => {
    it('is disabled when titleText is empty (even with context)', () => {
      const { container } = render(
        <TextOverlaySection {...buildProps({ hasContext: true, titleText: '' })} />,
      );
      const subtitleBtn = getSuggestButtons(container).find((b) =>
        b.tooltip.toLowerCase().includes('choose a title first'),
      );
      expect(subtitleBtn).toBeDefined();
      expect(subtitleBtn!.button).toBeDisabled();
    });

    it('is disabled when titleText is whitespace only', () => {
      const { container } = render(
        <TextOverlaySection {...buildProps({ hasContext: true, titleText: '   ' })} />,
      );
      const subtitleBtn = getSuggestButtons(container).find((b) =>
        b.tooltip.toLowerCase().includes('choose a title first'),
      );
      expect(subtitleBtn).toBeDefined();
      expect(subtitleBtn!.button).toBeDisabled();
    });

    it('is enabled when titleText has content', () => {
      const { container } = render(
        <TextOverlaySection {...buildProps({ hasContext: true, titleText: 'My Title' })} />,
      );
      // Both buttons should be 'AI Suggest' tooltip when both unlocked
      const aiSuggestButtons = getSuggestButtons(container).filter((b) => b.tooltip === 'AI Suggest');
      expect(aiSuggestButtons.length).toBe(2);
      expect(aiSuggestButtons.every((b) => !b.button.hasAttribute('disabled'))).toBe(true);
    });
  });

  describe('Loading states', () => {
    it('disables title button while suggesting (even with context)', () => {
      const { container } = render(
        <TextOverlaySection {...buildProps({ hasContext: true, isSuggestingTitle: true })} />,
      );
      const titleBtn = getSuggestButtons(container)[0];
      expect(titleBtn.button).toBeDisabled();
    });

    it('disables subtitle button while suggesting (even with title)', () => {
      const { container } = render(
        <TextOverlaySection
          {...buildProps({ hasContext: true, titleText: 'Title', isSuggestingSubtitle: true })}
        />,
      );
      const subtitleBtn = getSuggestButtons(container)[1];
      expect(subtitleBtn.button).toBeDisabled();
    });
  });
});
