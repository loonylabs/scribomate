// @vitest-environment jsdom
/**
 * JudyContext Visibility Tests
 *
 * Verifies the render-gate behavior coupled to the `tipsEnabled` user preference:
 * - tipsEnabled = true  ⇒ JudyIcon is rendered in the DOM
 * - tipsEnabled = false ⇒ JudyIcon is not rendered (and stops being rendered
 *   once the preference loads from the API).
 *
 * Regression guard for the "Toggle off in Settings doesn't hide Judy bubble" bug.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';

vi.mock('next/navigation', () => ({
  usePathname: () => '/whiteboard',
}));

vi.mock('@/lib/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user-123' } }),
}));

vi.mock('@/lib/config/featureFlags', () => ({
  isFeatureEnabled: () => true,
}));

vi.mock('@/lib/judy', () => ({
  judyEventBus: {
    on: vi.fn(() => () => {}),
    emit: vi.fn(),
  },
  judyEngine: {
    shouldShowJudy: vi.fn(async () => null),
    triggerRule: vi.fn(),
  },
  tourController: {
    startTour: vi.fn(),
    skipTour: vi.fn(),
    isActive: vi.fn(() => false),
  },
  incrementCacheEntry: vi.fn(),
  getAllCacheEntries: vi.fn(async () => []),
  isFirstTimeUser: vi.fn(async () => false),
  getJudyPreferences: vi.fn(),
  updateJudyPreference: vi.fn(),
  activateBeaconsForRule: vi.fn(),
  activateBeaconEvent: vi.fn(),
  // Mira FAQ surface — the test path '/whiteboard' is not a Mira page, so the
  // scope resolves to undefined and no FAQ/dot logic engages.
  getMiraFaqScope: vi.fn(() => undefined),
  getMiraFaq: vi.fn(() => []),
  miraFaqSeenKey: vi.fn((s: string) => `mira-faq-seen:${s}`),
  miraBeaconSelector: vi.fn((t: string) => `[data-tour="${t}"]`),
  deriveShowHelpDot: vi.fn(() => false),
  MIRA_FAQ_SEEN_KEY_PREFIX: 'mira-faq-seen:',
  DEFAULT_BEACON_DURATION: 3000,
}));

import { JudyProvider } from '@/lib/contexts/JudyContext';
import { getJudyPreferences } from '@/lib/judy';

const mockGetPrefs = getJudyPreferences as ReturnType<typeof vi.fn>;

const ICON_LABEL = /judy\.aria\.openButton/i;

describe('JudyContext visibility (render gate on tipsEnabled)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the Judy icon when tipsEnabled resolves to true', async () => {
    mockGetPrefs.mockResolvedValue({ tipsEnabled: true });

    render(
      <JudyProvider>
        <div data-testid="child">child</div>
      </JudyProvider>
    );

    expect(screen.getByTestId('child')).toBeInTheDocument();

    await waitFor(() => {
      expect(mockGetPrefs).toHaveBeenCalled();
    });

    expect(screen.getByRole('button', { name: ICON_LABEL })).toBeInTheDocument();
  });

  it('hides the Judy icon when tipsEnabled resolves to false', async () => {
    mockGetPrefs.mockResolvedValue({ tipsEnabled: false });

    render(
      <JudyProvider>
        <div data-testid="child">child</div>
      </JudyProvider>
    );

    expect(screen.getByTestId('child')).toBeInTheDocument();

    await waitFor(() => {
      expect(mockGetPrefs).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: ICON_LABEL })).not.toBeInTheDocument();
    });
  });

  it('keeps rendering children regardless of tipsEnabled value', async () => {
    mockGetPrefs.mockResolvedValue({ tipsEnabled: false });

    render(
      <JudyProvider>
        <div data-testid="app-content">app</div>
      </JudyProvider>
    );

    await waitFor(() => {
      expect(mockGetPrefs).toHaveBeenCalled();
    });

    expect(screen.getByTestId('app-content')).toBeInTheDocument();
  });
});
