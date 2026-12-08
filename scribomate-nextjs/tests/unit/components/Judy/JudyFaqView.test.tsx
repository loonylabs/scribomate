// @vitest-environment jsdom
/**
 * JudyFaqView rendering + interaction tests.
 *
 * Test items are decoupled from the real FAQ content so the test asserts
 * behaviour (list vs. answer, beacon-only vs. text), not copy.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string, fb?: string) => fb ?? k }),
}));

import { JudyFaqView, type FaqViewState } from '@/components/Judy/JudyFaqView';
import type { MiraFaqItem } from '@/lib/judy';

const ITEMS: MiraFaqItem[] = [
  { id: 'text-only', questionKey: 'q.text', answerKey: 'a.text' },
  { id: 'beacon-only', questionKey: 'q.beacon', beaconTarget: 'mira-x', beaconIntensity: 'strong' },
  { id: 'both', questionKey: 'q.both', answerKey: 'a.both', beaconTarget: 'mira-y' },
];

function setup(faqState: FaqViewState, overrides: Partial<Parameters<typeof JudyFaqView>[0]> = {}) {
  const handlers = {
    onSelectQuestion: vi.fn(),
    onBackToList: vi.fn(),
    onShowBeacon: vi.fn(),
    onClose: vi.fn(),
  };
  render(<JudyFaqView items={ITEMS} faqState={faqState} {...handlers} {...overrides} />);
  return handlers;
}

describe('JudyFaqView — list mode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders one button per item', () => {
    setup({ mode: 'list' });
    expect(screen.getByRole('button', { name: 'q.text' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'q.beacon' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'q.both' })).toBeInTheDocument();
  });

  it('opens the answer detail for a question with a text answer', () => {
    const h = setup({ mode: 'list' });
    fireEvent.click(screen.getByRole('button', { name: 'q.text' }));
    expect(h.onSelectQuestion).toHaveBeenCalledWith(ITEMS[0]);
    expect(h.onShowBeacon).not.toHaveBeenCalled();
  });

  it('fires the beacon directly for a beacon-only question', () => {
    const h = setup({ mode: 'list' });
    fireEvent.click(screen.getByRole('button', { name: 'q.beacon' }));
    expect(h.onShowBeacon).toHaveBeenCalledWith(ITEMS[1]);
    expect(h.onSelectQuestion).not.toHaveBeenCalled();
  });
});

describe('JudyFaqView — answer mode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows question, answer and back link; no "show me" without a beacon target', () => {
    const h = setup({ mode: 'answer', item: ITEMS[0] });
    expect(screen.getByText('q.text')).toBeInTheDocument();
    expect(screen.getByText('a.text')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    expect(h.onBackToList).toHaveBeenCalled();

    expect(screen.queryByRole('button', { name: /Zeigs mir/ })).not.toBeInTheDocument();
  });

  it('offers "show me" when the item has a beacon target', () => {
    const h = setup({ mode: 'answer', item: ITEMS[2] });
    const showMe = screen.getByRole('button', { name: /Zeigs mir/ });
    fireEvent.click(showMe);
    expect(h.onShowBeacon).toHaveBeenCalledWith(ITEMS[2]);
  });
});
