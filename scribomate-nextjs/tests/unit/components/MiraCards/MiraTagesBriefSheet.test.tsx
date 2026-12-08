// @vitest-environment jsdom
/**
 * MiraTagesBriefSheet — rendering logic based on state.packWaitingToday + isFirstVisit.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'de' } }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/lib/hooks/mira/useMiraState', () => ({
  useMiraState: vi.fn(),
}));

import { useMiraState } from '@/lib/hooks/mira/useMiraState';
import { MiraTagesBriefSheet } from '@/components/MiraCards/MiraTagesBriefSheet';

const baseState = {
  miraDust: 0,
  kidName: null,
  kidAge: null,
  timezone: 'Europe/Berlin',
  deck: [],
  deckCount: 5,
  packWaitingToday: true,
  packOpenedToday: false,
  packOpenedAt: null,
  packOpenedCardCount: 0,
  packOpenedCardIds: [],
  dustDuplicateCount: 0,
  tonightPlayableCount: 0,
  tonightNewlyPlayableToday: 0,
  isFirstVisit: false,
};

describe('MiraTagesBriefSheet', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders null while state is loading', () => {
    vi.mocked(useMiraState).mockReturnValue({
      state: null,
      isLoading: true,
      error: null,
      refetch: vi.fn(),
    });
    const { container } = render(<MiraTagesBriefSheet />);
    expect(container.firstChild).toBeNull();
  });

  it('renders null when neither waiting nor opened today', () => {
    vi.mocked(useMiraState).mockReturnValue({
      state: { ...baseState, packWaitingToday: false, packOpenedToday: false },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    const { container } = render(<MiraTagesBriefSheet />);
    expect(container.firstChild).toBeNull();
  });

  it('renders first-visit branch on first visit (no deck yet)', () => {
    // Dashboard schnipsel is Mira's discovery surface — must show a Welcome
    // variant for new users, otherwise they have no entry point into Mira.
    vi.mocked(useMiraState).mockReturnValue({
      state: { ...baseState, isFirstVisit: true, deckCount: 0, packWaitingToday: false },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    const { container } = render(<MiraTagesBriefSheet />);
    expect(container.firstChild).not.toBeNull();
    expect(container.textContent).toContain('miraCards.dashboard.firstVisit.eyebrow');
    expect(container.textContent).toContain('miraCards.dashboard.firstVisit.title');
    expect(container.textContent).toContain('miraCards.dashboard.firstVisit.subtitle');
    expect(container.textContent).toContain('miraCards.dashboard.firstVisit.cta');
    expect(container.textContent).toContain('miraCards.dashboard.firstVisit.notation');
  });

  it('renders waiting branch (01) when pack is waiting + not first visit', () => {
    vi.mocked(useMiraState).mockReturnValue({
      state: baseState,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    const { container } = render(<MiraTagesBriefSheet />);
    expect(container.firstChild).not.toBeNull();
    expect(container.textContent).toContain('miraCards.dashboard.eyebrow');
    expect(container.textContent).toContain('miraCards.dashboard.title');
    expect(container.textContent).toContain('miraCards.dashboard.waiting.subtitle');
    expect(container.textContent).toContain('miraCards.dashboard.waiting.notation');
    expect(container.textContent).toContain('miraCards.dashboard.openLink');
  });

  it('renders opened branch (01b) when pack was opened today', () => {
    vi.mocked(useMiraState).mockReturnValue({
      state: {
        ...baseState,
        packWaitingToday: false,
        packOpenedToday: true,
        packOpenedAt: '2026-05-26T05:12:00.000Z',
        packOpenedCardCount: 2,
      },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });
    const { container } = render(<MiraTagesBriefSheet />);
    expect(container.firstChild).not.toBeNull();
    expect(container.textContent).toContain('miraCards.dashboard.opened.title');
    expect(container.textContent).toContain('miraCards.dashboard.opened.subtitle');
    expect(container.textContent).toContain('miraCards.dashboard.opened.notation');
    expect(container.textContent).toContain('miraCards.dashboard.opened.hubLink');
  });
});
