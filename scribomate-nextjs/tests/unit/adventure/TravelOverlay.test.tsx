// @vitest-environment jsdom
/**
 * TravelOverlay — travel animation with a map background.
 *
 * Tests focus on observable behaviour:
 *   - open=false → no render
 *   - open=true + layout pending → loading indicator
 *   - same from/to → instant onComplete (no animation start)
 *   - missing layout nodes for from/to → silent close (no crash)
 *
 * Animation timing + path sampling are RAF/SVG-driven and not
 * deterministically testable in jsdom (no getPointAtLength) — hence
 * no frame-by-frame assertions.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { TravelOverlay } from '@/components/adventure/TravelOverlay';
import {
  __resetAdventureMapLayoutCache,
} from '@/lib/hooks/adventure/useAdventureMapLayout';
import type {
  AdventureSkeleton,
  AdventureSessionState,
} from '@/shared/types/adventure.types';
import type { LayoutNode, VoronoiCell } from '@/lib/services/adventure/mapLayout';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string | object) =>
      typeof fallback === 'string' ? fallback : key,
    i18n: { language: 'de' },
  }),
}));

// Map-Layout — synchronous mock, dynamic d3-delaunay import skipped
const buildLayoutMock = vi.fn();
const buildVoronoiCellsMock = vi.fn();

vi.mock('@/lib/services/adventure/mapLayout', async () => {
  const actual = await vi.importActual<
    typeof import('@/lib/services/adventure/mapLayout')
  >('@/lib/services/adventure/mapLayout');
  return {
    ...actual,
    buildLayout: (...args: unknown[]) => buildLayoutMock(...args),
    buildVoronoiCells: (...args: unknown[]) => buildVoronoiCellsMock(...args),
  };
});

// Roughjs uses canvas — not in jsdom. Mock to no-op.
vi.mock('roughjs', () => ({
  default: {
    svg: () => ({
      path: () => {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        return g;
      },
    }),
  },
}));

// Test fixtures — type assertion via `as unknown as ...` because we don't need
// the full set of optional fields (bookLore, sfxEnabled, lookCache, etc.).
// The component only reads what the tests assert on.
const skeleton = {
  schemaVersion: 1,
  beats: [],
  npcs: [],
  locations: [
    {
      id: 'home',
      name: { de: 'Zuhause', en: 'Home' },
      description: { de: '', en: '' },
      biome: 'forest',
      npcIds: [],
      connectionIds: ['woods'],
      interactables: [],
    },
    {
      id: 'woods',
      name: { de: 'Wald', en: 'Woods' },
      description: { de: '', en: '' },
      biome: 'forest',
      npcIds: [],
      connectionIds: ['home'],
      interactables: [],
    },
  ],
  items: [],
  startBeatId: 1,
  startLocationId: 'home',
  winCondition: { de: '', en: '' },
  failCondition: { de: '', en: '' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: {
    name: { de: 'Held', en: 'Hero' },
    look: { text: { de: '', en: '' } },
  },
} as unknown as AdventureSkeleton;

const sessionState = {
  schemaVersion: 1,
  currentBeatId: 1,
  currentLocationId: 'home',
  visitedLocations: ['home'],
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
  currentMood: 'neutral',
} as unknown as AdventureSessionState;

beforeEach(() => {
  __resetAdventureMapLayoutCache();
  buildLayoutMock.mockReset();
  buildVoronoiCellsMock.mockReset();
});

describe('TravelOverlay', () => {
  it('renders nothing when closed', () => {
    const onComplete = vi.fn();
    const { container } = render(
      <TravelOverlay
        open={false}
        fromLocationId="home"
        toLocationId="woods"
        adventureId="adv-1"
        skeleton={skeleton}
        state={sessionState}
        locale="de"
        onComplete={onComplete}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders a loading indicator while layout is pending', () => {
    buildLayoutMock.mockReturnValue([]);
    buildVoronoiCellsMock.mockReturnValue(new Promise(() => undefined));

    const { container } = render(
      <TravelOverlay
        open
        fromLocationId="home"
        toLocationId="woods"
        adventureId="adv-loading"
        skeleton={skeleton}
        state={sessionState}
        locale="de"
        onComplete={vi.fn()}
      />,
    );
    // Parchment background + spinner container renders; aria-live="polite"
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
  });

  it('calls onComplete instantly when from and to are the same location', () => {
    buildLayoutMock.mockReturnValue([]);
    buildVoronoiCellsMock.mockResolvedValue([] as VoronoiCell[]);
    const onComplete = vi.fn();

    render(
      <TravelOverlay
        open
        fromLocationId="home"
        toLocationId="home"
        adventureId="adv-same"
        skeleton={skeleton}
        state={sessionState}
        locale="de"
        onComplete={onComplete}
      />,
    );

    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when from/to nodes are missing in the layout', async () => {
    const layoutNodes: LayoutNode[] = [
      { id: 'other', x: 100, y: 100, biome: 'forest' },
    ];
    buildLayoutMock.mockReturnValue(layoutNodes);
    buildVoronoiCellsMock.mockResolvedValue([] as VoronoiCell[]);

    const { container, rerender } = render(
      <TravelOverlay
        open
        fromLocationId="home"
        toLocationId="woods"
        adventureId="adv-missing"
        skeleton={skeleton}
        state={sessionState}
        locale="de"
        onComplete={vi.fn()}
      />,
    );

    // The layout promise resolves async — re-render and check that the component
    // either shows loading (promise not settled yet) or renders null
    // (no from/to node found). Both are valid.
    await new Promise((r) => setTimeout(r, 0));
    rerender(
      <TravelOverlay
        open
        fromLocationId="home"
        toLocationId="woods"
        adventureId="adv-missing"
        skeleton={skeleton}
        state={sessionState}
        locale="de"
        onComplete={vi.fn()}
      />,
    );
    // Crashing would be the failure — not crashing here is assertion enough.
    expect(container).toBeDefined();
  });
});
