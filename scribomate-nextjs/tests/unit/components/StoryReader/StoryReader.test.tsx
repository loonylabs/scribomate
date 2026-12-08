// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// Mock i18next — return the canonical English label per key so assertions
// stay readable and don't depend on i18n initialization in the test env.
const TRANSLATIONS_EN: Record<string, string> = {
  'storyReader.empty.noChapters': '(No chapters yet.)',
  'storyReader.empty.noContent': '(No content yet for this chapter.)',
  'storyReader.topbar.home': 'Home',
  'storyReader.untitled': 'Untitled',
  'storyReader.modeBadge': 'Story Spark',
  'storyReader.meta.chapters': 'Chapters',
  'storyReader.meta.words': 'Words',
  'storyReader.nav.previous': 'Previous',
  'storyReader.nav.next': 'Next',
};
const TRANSLATIONS_DE: Record<string, string> = {
  'storyReader.empty.noChapters': '(Noch keine Kapitel vorhanden.)',
};

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { lng?: string; defaultValue?: string }) => {
      const lng = opts?.lng ?? 'en';
      const dict = lng === 'de' ? TRANSLATIONS_DE : TRANSLATIONS_EN;
      return dict[key] ?? opts?.defaultValue ?? key;
    },
    i18n: { language: 'en' },
  }),
}));

import { StoryReader } from '@/components/shared/StoryReader/StoryReader';
import type { StoryReaderViewModel } from '@/components/shared/StoryReader/StoryReader.types';

const minimalVM: StoryReaderViewModel = {
  bookId: 'b1',
  title: 'Untitled Story',
  sections: [
    { id: 's1', order: 0, name: 'Chapter 1', content: 'Hello world.', wordCount: 2 },
  ],
};

const fullVM: StoryReaderViewModel = {
  bookId: 'b2',
  title: 'A Cosy Tale',
  pitch: 'A child finds a key.',
  mode: 'classic',
  sections: [
    { id: 's1', order: 0, name: 'Opening', content: 'Once upon a time.', wordCount: 4 },
    { id: 's2', order: 1, name: 'Middle', content: 'Things happen.\n\nMore happen.', wordCount: 4 },
    { id: 's3', order: 2, name: 'End', content: 'The end.', wordCount: 2 },
  ],
};

beforeEach(() => {
  window.localStorage.clear();
});

describe('StoryReader', () => {
  it('renders minimal VM (title + one section, no pitch, no mode badge)', () => {
    render(<StoryReader viewModel={minimalVM} locale="en" />);
    expect(screen.getByText('Untitled Story')).toBeInTheDocument();
    expect(screen.getByText('Hello world.')).toBeInTheDocument();
    expect(screen.queryByText('Story Spark')).not.toBeInTheDocument();
  });

  it('renders mode badge for spark modes but not whiteboard', () => {
    const { rerender } = render(<StoryReader viewModel={fullVM} locale="en" />);
    expect(screen.getByText('Story Spark')).toBeInTheDocument();

    rerender(<StoryReader viewModel={{ ...fullVM, mode: 'whiteboard' }} locale="en" />);
    expect(screen.queryByText('Story Spark')).not.toBeInTheDocument();
  });

  it('renders pitch under title when provided', () => {
    render(<StoryReader viewModel={fullVM} locale="en" />);
    expect(screen.getByText('"A child finds a key."')).toBeInTheDocument();
  });

  it('shows meta totals (chapters + words)', () => {
    render(<StoryReader viewModel={fullVM} locale="en" />);
    expect(screen.getByText(/3 Chapters/)).toBeInTheDocument();
    expect(screen.getByText(/10 Words/)).toBeInTheDocument();
  });

  it('navigates between chapters via pill clicks', () => {
    render(<StoryReader viewModel={fullVM} locale="en" />);
    expect(screen.getByText('Once upon a time.')).toBeInTheDocument();

    fireEvent.click(screen.getByText('2. Middle'));
    expect(screen.getByText('Things happen.')).toBeInTheDocument();
    expect(screen.getByText('More happen.')).toBeInTheDocument();
  });

  it('navigates via Next/Previous buttons and disables at bounds', () => {
    render(<StoryReader viewModel={fullVM} locale="en" />);
    const next = screen.getByText(/Next/);
    fireEvent.click(next);
    fireEvent.click(next);
    expect(screen.getByText('The end.')).toBeInTheDocument();
    expect(next.closest('button')).toBeDisabled();
  });

  it('shows Back link only when not embedded', () => {
    const onBack = vi.fn();
    const { rerender } = render(<StoryReader viewModel={fullVM} locale="en" onBack={onBack} />);
    const backBtn = screen.getByText('Home');
    fireEvent.click(backBtn);
    expect(onBack).toHaveBeenCalled();

    rerender(<StoryReader viewModel={fullVM} locale="en" embedded onBack={onBack} />);
    expect(screen.queryByText('Home')).not.toBeInTheDocument();
  });

  it('persists position to localStorage and restores on remount', () => {
    const { unmount } = render(<StoryReader viewModel={fullVM} locale="en" />);
    fireEvent.click(screen.getByText('3. End'));
    expect(screen.getByText('The end.')).toBeInTheDocument();

    unmount();
    expect(window.localStorage.getItem('storyReader:position:b2')).toBe('2');

    render(<StoryReader viewModel={fullVM} locale="en" />);
    expect(screen.getByText('The end.')).toBeInTheDocument();
  });

  it('falls back to (No content yet) for empty section content', () => {
    const vm: StoryReaderViewModel = {
      bookId: 'b3',
      title: 'T',
      sections: [{ id: 'x', order: 0, name: 'X', content: '', wordCount: 0 }],
    };
    render(<StoryReader viewModel={vm} locale="en" />);
    expect(screen.getByText('(No content yet for this chapter.)')).toBeInTheDocument();
  });

  it('renders empty-state when no sections', () => {
    const vm: StoryReaderViewModel = { bookId: 'b4', title: 'T', sections: [] };
    render(<StoryReader viewModel={vm} locale="de" />);
    expect(screen.getByText('(Noch keine Kapitel vorhanden.)')).toBeInTheDocument();
  });
});
