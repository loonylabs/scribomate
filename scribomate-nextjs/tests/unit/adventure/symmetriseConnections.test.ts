/**
 * symmetriseConnections — Post-Processor sub-pass that mirrors one-way edges.
 *
 * The build-map LLM occasionally produces asymmetric connection lists:
 *
 *   A.connectionIds = ['B']   ← A knows the door to B
 *   B.connectionIds = []      ← B does NOT mention A
 *
 * Validator + walkthroughEngine treat the graph as undirected (symmetric BFS
 * with reverse-edge scan), but eventApplier rejects `locationChange` when the
 * source location does NOT list the target in connectionIds. The mismatch
 * produces "validator/walkthrough drift" failures during build.
 *
 * This sub-pass MUST normalise the graph BEFORE the validator runs so the
 * three components agree on which transitions are legal.
 *
 * Regression fixture: tests/unit/adventure/fixtures/asymmetric-connections-skeleton.json
 * (graph of the originally-failing build dump; every text field replaced by synthetic text).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { postProcessSkeleton } from '@/lib/services/adventure/skeletonPostProcessor';
import type {
  AdventureSkeleton,
  AdventureBeat,
  AdventureLocation,
  AdventureItem,
  AdventureNPC,
} from '@/shared/types/adventure.types';

// ============================================================================
// Builders (kept minimal — only what we need for these tests)
// ============================================================================

const beat = (id: number, overrides: Partial<AdventureBeat> = {}): AdventureBeat => ({
  id,
  type: 'OBSTACLE',
  title: { de: `B${id}` },
  summary: { de: '...' },
  completionCriteria: 'done',
  completion: { kind: 'all-of', triggers: [] },
  ...overrides,
});

const loc = (id: string, overrides: Partial<AdventureLocation> = {}): AdventureLocation => ({
  id,
  name: { de: id },
  description: { de: '...' },
  npcIds: [],
  connectionIds: [],
  interactables: [],
  biome: 'plains',
  ...overrides,
});

const skeleton = (overrides: Partial<AdventureSkeleton> = {}): AdventureSkeleton => ({
  schemaVersion: 1,
  beats: [beat(1, { type: 'HOOK' }), beat(2, { type: 'RESOLUTION' })],
  npcs: [],
  locations: [loc('loc_start')],
  items: [],
  startBeatId: 1,
  startLocationId: 'loc_start',
  winCondition: { de: 'w' },
  failCondition: { de: 'l' },
  adventureGenre: 'friendship',
  themes: [],
  playerSelf: {
    name: { de: '' },
    look: { text: { de: '' } },
  },
  ...overrides,
});

// ============================================================================
// Tests
// ============================================================================

describe('postProcessSkeleton — symmetriseConnections', () => {
  it('mirrors a missing reverse edge', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', { connectionIds: ['loc_b'] }), // A → B
        loc('loc_b'),                                    // B has no connections
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    const b = out.locations.find((l) => l.id === 'loc_b')!;
    expect(b.connectionIds).toContain('loc_start');
    expect(fixes).toContainEqual(
      expect.objectContaining({
        kind: 'connection-mirrored',
        from: 'loc_start',
        to: 'loc_b',
      }),
    );
  });

  it('leaves already-symmetric edges untouched (no fix reported)', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', { connectionIds: ['loc_b'] }),
        loc('loc_b', { connectionIds: ['loc_start'] }),
      ],
    });
    const { fixes } = postProcessSkeleton(s);
    expect(fixes.filter((f) => f.kind === 'connection-mirrored')).toHaveLength(0);
  });

  it('handles a three-node chain with one missing reverse', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', { connectionIds: ['loc_mid'] }),
        loc('loc_mid', { connectionIds: ['loc_start', 'loc_end'] }),
        loc('loc_end'), // missing reverse to loc_mid
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    expect(out.locations.find((l) => l.id === 'loc_end')!.connectionIds).toContain('loc_mid');
    expect(fixes.filter((f) => f.kind === 'connection-mirrored')).toHaveLength(1);
  });

  it('is idempotent (running post-processor twice changes nothing)', () => {
    const s = skeleton({
      locations: [
        loc('loc_start', { connectionIds: ['loc_b'] }),
        loc('loc_b'),
      ],
    });
    const once = postProcessSkeleton(s).skeleton;
    const twice = postProcessSkeleton(once).skeleton;
    expect(twice.locations).toEqual(once.locations);
  });

  it('does not duplicate an existing entry when re-mirroring', () => {
    // Pathological: A → B, B → A AND B → A (duplicated reverse).
    const s = skeleton({
      locations: [
        loc('loc_start', { connectionIds: ['loc_b'] }),
        loc('loc_b', { connectionIds: ['loc_start', 'loc_start'] }),
      ],
    });
    const { skeleton: out } = postProcessSkeleton(s);
    // No new duplicate added — Set semantics expected after mirror pass.
    const aRefs = out.locations.find((l) => l.id === 'loc_b')!.connectionIds.filter((c) => c === 'loc_start');
    expect(aRefs.length).toBeGreaterThanOrEqual(1);
    // Spec: symmetrise dedupes too (cheap, prevents weird BFS doubles).
    expect(aRefs.length).toBe(1);
  });

  it('drops references to non-existent locations rather than mirroring them', () => {
    // If A → ghost (location does not exist), no mirror is created.
    // The orphan-id is a separate bug — symmetrise must not invent locations.
    const s = skeleton({
      locations: [
        loc('loc_start', { connectionIds: ['loc_ghost'] }),
      ],
    });
    const { skeleton: out, fixes } = postProcessSkeleton(s);
    // Either A's reference stays + no ghost-location appears, OR A's
    // reference is removed. EITHER WAY: no new fake location is created.
    expect(out.locations.find((l) => l.id === 'loc_ghost')).toBeUndefined();
    // No mirror-fix should be emitted because the target doesn't exist.
    expect(fixes.filter((f) => f.kind === 'connection-mirrored')).toHaveLength(0);
  });
});

// ============================================================================
// Regression: asymmetric-connections skeleton (shape of a real failing build dump; all text synthetic)
// ============================================================================

describe('postProcessSkeleton — asymmetric-connections fixture', () => {
  const fixturePath = resolve(
    __dirname,
    'fixtures/asymmetric-connections-skeleton.json',
  );

  it('fixture exposes the original asymmetry (regression baseline)', () => {
    const sk = JSON.parse(readFileSync(fixturePath, 'utf-8')) as AdventureSkeleton;
    const dachsbau = sk.locations.find((l) => l.id === 'loc_dachsbau_nebenan')!;
    const ausgang = sk.locations.find((l) => l.id === 'loc_ausgang_am_stumpf')!;
    expect(dachsbau.connectionIds).toContain('loc_ausgang_am_stumpf'); // A → B exists
    expect(ausgang.connectionIds).not.toContain('loc_dachsbau_nebenan'); // B → A missing — root cause
  });

  it('post-processor mirrors the missing edge so engine + validator agree', () => {
    const sk = JSON.parse(readFileSync(fixturePath, 'utf-8')) as AdventureSkeleton;
    const { skeleton: out, fixes } = postProcessSkeleton(sk);
    const ausgang = out.locations.find((l) => l.id === 'loc_ausgang_am_stumpf')!;
    expect(ausgang.connectionIds).toContain('loc_dachsbau_nebenan');
    expect(fixes).toContainEqual(
      expect.objectContaining({
        kind: 'connection-mirrored',
        from: 'loc_dachsbau_nebenan',
        to: 'loc_ausgang_am_stumpf',
      }),
    );
  });
});
