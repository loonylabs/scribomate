// @vitest-environment jsdom
/**
 * AdventureLocationMap — back-arrow uses router.back() (not <Link>).
 *
 * Regression-guard for Bug-2: the Map's top-left back arrow used to be a
 * <Link href="/adventure/[id]">, which is a router.push. Every Shell↔Map
 * round-trip pushed a fresh entry onto the history stack, so the Shell's
 * subsequent router.back() (top-left arrow) popped *into the Map* instead
 * of leaving the adventure. The fix routes the arrow through
 * router.back() with a history-length fallback for the deep-link case.
 *
 * Heavy mocking is intentional — the component pulls in audio, sfx, map
 * layout and a Canvas child that aren't relevant to the back-nav contract.
 * We stub everything except the header so the test stays focused.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const mockBack = vi.fn();
const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    i18n: { language: 'de' },
  }),
}));

vi.mock('@/lib/hooks/adventure/useAdventureSession', () => ({
  useAdventureSession: () => ({
    isLoading: false,
    error: null,
    adventure: {
      id: 'adv1',
      title: { de: 'Test', en: 'Test' },
      skeleton: {
        schemaVersion: 1,
        beats: [],
        npcs: [],
        locations: [
          {
            id: 'loc_a',
            name: { de: 'A', en: 'A' },
            description: { de: '', en: '' },
            biome: 'forest',
            npcIds: [],
            connectionIds: ['loc_b'],
            interactables: [],
          },
          {
            id: 'loc_b',
            name: { de: 'B', en: 'B' },
            description: { de: '', en: '' },
            biome: 'forest',
            npcIds: [],
            connectionIds: ['loc_a'],
            interactables: [],
          },
        ],
        items: [],
        startBeatId: 1,
        startLocationId: 'loc_a',
        winCondition: { de: '', en: '' },
        failCondition: { de: '', en: '' },
        adventureGenre: 'friendship',
        themes: [],
      },
    },
    session: {
      id: 's',
      adventure_id: 'adv1',
      user_id: 'u',
      state: {
        currentLocationId: 'loc_a',
        currentBeatId: 1,
        visitedLocations: ['loc_a'],
        inventory: [],
        knowledgeGained: [],
        npcStatuses: {},
        beatProgress: {},
        stuckTurns: 0,
        lookCache: {},
        discoveredInteractables: {},
        turnLog: [],
        ttsEnabled: false,
        sfxEnabled: true,
      },
      status: 'active',
      restart_count: 0,
      started_at: '',
      last_played_at: '',
      completed_at: null,
    },
    isProcessing: false,
    takeMoveAction: vi.fn(),
    markTravelAnimatedTo: vi.fn(),
  }),
}));

vi.mock('@/lib/hooks/adventure/useAdventureSfx', () => ({
  useAdventureSfx: () => ({ play: vi.fn() }),
}));

vi.mock('@/lib/hooks/adventure/useAudioPreferences', () => ({
  useAudioPreferences: () => ({ prefs: {} }),
}));

vi.mock('@/lib/hooks/adventure/useAdventureMapLayout', () => ({
  useAdventureMapLayout: () => ({
    nodes: [
      { id: 'loc_a', x: 100, y: 100, biome: 'forest' },
      { id: 'loc_b', x: 200, y: 200, biome: 'forest' },
    ],
    cells: [],
    seed: 1,
  }),
}));

vi.mock('@/components/adventure/AdventureMapCanvas', () => ({
  AdventureMapCanvas: () => <div data-testid="canvas-stub" />,
}));

vi.mock('@/components/adventure/TravelOverlay', () => ({
  TravelOverlay: () => <div data-testid="travel-stub" />,
}));

// Import AFTER mocks are registered.
import { AdventureLocationMap } from '@/components/adventure/AdventureLocationMap';

describe('AdventureLocationMap — back-arrow navigation (Bug-2 guard)', () => {
  beforeEach(() => {
    mockBack.mockReset();
    mockPush.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls router.back() when there is in-app history to pop', () => {
    // Simulate: user navigated whiteboard → Shell → Map. history.length > 1.
    Object.defineProperty(window, 'history', {
      configurable: true,
      value: { ...window.history, length: 3 },
    });

    render(<AdventureLocationMap adventureId="adv1" />);

    const backButton = screen.getByRole('button', { name: 'Zurück' });
    fireEvent.click(backButton);

    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('falls back to router.push when the map is opened as a deep link', () => {
    // Simulate cold-load: no in-app history. router.back() would leave the
    // app entirely, so we explicitly route to the Shell instead.
    Object.defineProperty(window, 'history', {
      configurable: true,
      value: { ...window.history, length: 1 },
    });

    render(<AdventureLocationMap adventureId="adv1" />);

    const backButton = screen.getByRole('button', { name: 'Zurück' });
    fireEvent.click(backButton);

    expect(mockPush).toHaveBeenCalledWith('/adventure/adv1');
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('uses a <button> for the back arrow, not a <Link> (the regression)', () => {
    Object.defineProperty(window, 'history', {
      configurable: true,
      value: { ...window.history, length: 3 },
    });

    render(<AdventureLocationMap adventureId="adv1" />);
    const backEl = screen.getByRole('button', { name: 'Zurück' });
    expect(backEl.tagName).toBe('BUTTON');
    // A reverted-to-Link state would render an <a> with an href; assert
    // absence so the regression cannot sneak back via refactor.
    expect(backEl.getAttribute('href')).toBeNull();
  });
});
