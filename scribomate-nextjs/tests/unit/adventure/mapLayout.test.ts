/**
 * mapLayout — BFS distance + clamp + determinism.
 *
 * Voronoi cells (buildVoronoiCells) are not tested here — d3-delaunay
 * loads dynamically and the output is a visual tile pattern that is better
 * verified by hand in a real browser.
 */
import { describe, it, expect } from 'vitest';
import {
  bfsDistances,
  buildLayout,
  computeMinLocDistance,
  edgePath,
  hashStringToInt,
  mulberry32,
  MAP_W,
  MAP_H,
  PAD_X,
  PAD_TOP,
  PAD_BOTTOM,
} from '@/lib/services/adventure/mapLayout';
import type { AdventureSkeleton } from '@/shared/types/adventure.types';

function makeSkeleton(
  locations: Array<{
    id: string;
    biome?: 'plains' | 'forest' | 'mountain' | 'water' | 'urban';
    connectionIds?: string[];
  }>,
  startId: string,
): AdventureSkeleton {
  return {
    schemaVersion: 1,
    beats: [],
    npcs: [],
    items: [],
    locations: locations.map((l) => ({
      id: l.id,
      name: { de: l.id, en: l.id },
      description: { de: '', en: '' },
      npcIds: [],
      connectionIds: l.connectionIds ?? [],
      interactables: [],
      biome: l.biome ?? 'plains',
    })),
    startBeatId: 1,
    startLocationId: startId,
    winCondition: { de: '', en: '' },
    failCondition: { de: '', en: '' },
    adventureGenre: 'friendship',
    themes: [],
    playerSelf: {
      name: { de: '', en: '' },
      look: { text: { de: '', en: '' } },
    },
  };
}

describe('mapLayout', () => {
  describe('hashStringToInt', () => {
    it('is stable for the same input', () => {
      expect(hashStringToInt('foo')).toBe(hashStringToInt('foo'));
      expect(hashStringToInt('abc-123')).toBe(hashStringToInt('abc-123'));
    });
    it('returns a positive integer', () => {
      expect(hashStringToInt('x')).toBeGreaterThan(0);
      expect(hashStringToInt('long-uuid-deadbeef-1234')).toBeGreaterThan(0);
    });
    it('produces different hashes for different inputs', () => {
      expect(hashStringToInt('a')).not.toBe(hashStringToInt('b'));
    });
  });

  describe('mulberry32', () => {
    it('produces the same sequence for the same seed', () => {
      const a = mulberry32(42);
      const b = mulberry32(42);
      expect([a(), a(), a(), a()]).toEqual([b(), b(), b(), b()]);
    });
    it('produces different sequences for different seeds', () => {
      const a = mulberry32(1);
      const b = mulberry32(2);
      expect(a()).not.toBe(b());
    });
    it('values are in [0, 1)', () => {
      const r = mulberry32(7);
      for (let i = 0; i < 100; i++) {
        const v = r();
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(1);
      }
    });
  });

  describe('bfsDistances', () => {
    it('start location has distance 0', () => {
      const skel = makeSkeleton([{ id: 'a' }, { id: 'b', connectionIds: ['a'] }], 'a');
      const dist = bfsDistances(skel);
      expect(dist.a).toBe(0);
    });

    it('linear chain has correct distances', () => {
      const skel = makeSkeleton(
        [
          { id: 'a', connectionIds: ['b'] },
          { id: 'b', connectionIds: ['c'] },
          { id: 'c', connectionIds: ['d'] },
          { id: 'd' },
        ],
        'a',
      );
      const dist = bfsDistances(skel);
      expect(dist).toEqual({ a: 0, b: 1, c: 2, d: 3 });
    });

    it('treats connections as bidirectional even when only declared one-way', () => {
      // a -> b, but b does NOT list a back. BFS should still reach via the reverse.
      const skel = makeSkeleton(
        [
          { id: 'a', connectionIds: ['b'] },
          { id: 'b', connectionIds: [] }, // no back-edge declared
        ],
        'a',
      );
      const dist = bfsDistances(skel);
      expect(dist.b).toBe(1);

      // Reverse start should also reach a
      const reversed = makeSkeleton(
        [
          { id: 'a', connectionIds: ['b'] },
          { id: 'b', connectionIds: [] },
        ],
        'b',
      );
      expect(bfsDistances(reversed).a).toBe(1);
    });

    it('disconnected locations get fallback distance 0', () => {
      const skel = makeSkeleton(
        [
          { id: 'a' },
          { id: 'b', connectionIds: ['a'] },
          { id: 'island' }, // not reachable
        ],
        'a',
      );
      const dist = bfsDistances(skel);
      expect(dist.island).toBe(0);
    });
  });

  describe('buildLayout', () => {
    it('pins the start location to the map center', () => {
      const skel = makeSkeleton(
        [
          { id: 'start' },
          { id: 'b', connectionIds: ['start'] },
        ],
        'start',
      );
      const nodes = buildLayout(skel, 1);
      const start = nodes.find((n) => n.id === 'start')!;
      expect(start.x).toBeCloseTo(MAP_W / 2);
      expect(start.y).toBeCloseTo(MAP_H / 2);
    });

    it('keeps every position inside the safe-inset bounds', () => {
      const skel = makeSkeleton(
        [
          { id: 'start' },
          { id: 'b', biome: 'forest', connectionIds: ['start'] },
          { id: 'c', biome: 'mountain', connectionIds: ['b'] },
          { id: 'd', biome: 'water', connectionIds: ['c'] },
          { id: 'e', biome: 'urban', connectionIds: ['d'] },
          { id: 'f', biome: 'plains', connectionIds: ['e'] },
        ],
        'start',
      );
      // Try a handful of seeds — clamp must hold for all
      for (const seed of [1, 7, 42, 99, 12345, 987654321]) {
        const nodes = buildLayout(skel, seed);
        for (const n of nodes) {
          expect(n.x, `seed ${seed} loc ${n.id} x`).toBeGreaterThanOrEqual(PAD_X);
          expect(n.x, `seed ${seed} loc ${n.id} x`).toBeLessThanOrEqual(MAP_W - PAD_X);
          expect(n.y, `seed ${seed} loc ${n.id} y`).toBeGreaterThanOrEqual(PAD_TOP);
          expect(n.y, `seed ${seed} loc ${n.id} y`).toBeLessThanOrEqual(MAP_H - PAD_BOTTOM);
        }
      }
    });

    it('is deterministic: same seed yields identical positions', () => {
      const skel = makeSkeleton(
        [
          { id: 'a' },
          { id: 'b', biome: 'forest', connectionIds: ['a'] },
          { id: 'c', biome: 'mountain', connectionIds: ['a'] },
          { id: 'd', biome: 'water', connectionIds: ['b'] },
        ],
        'a',
      );
      const run1 = buildLayout(skel, 555);
      const run2 = buildLayout(skel, 555);
      expect(run1).toEqual(run2);
    });

    it('different seeds yield different layouts (except for the pinned start)', () => {
      const skel = makeSkeleton(
        [
          { id: 'a' },
          { id: 'b', biome: 'forest', connectionIds: ['a'] },
          { id: 'c', biome: 'mountain', connectionIds: ['a'] },
        ],
        'a',
      );
      const r1 = buildLayout(skel, 1);
      const r2 = buildLayout(skel, 2);
      const b1 = r1.find((n) => n.id === 'b')!;
      const b2 = r2.find((n) => n.id === 'b')!;
      // Either x or y should differ (very unlikely to collide given the jitter terms)
      expect(b1.x !== b2.x || b1.y !== b2.y).toBe(true);
    });

    it('returns one node per location', () => {
      const skel = makeSkeleton(
        [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
        'a',
      );
      const nodes = buildLayout(skel, 1);
      expect(nodes).toHaveLength(5);
      const ids = nodes.map((n) => n.id).sort();
      expect(ids).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    it('keeps every pair at least computeMinLocDistance(n) apart (3-loc single-biome stress)', () => {
      // 3-location chain — all in the same biome → simulates worst case that
      // previously clustered "Eingang" + "Großes Regallabyrinth" (entrance +
      // great shelf labyrinth) in the middle.
      const skel = makeSkeleton(
        [
          { id: 'a' },
          { id: 'b', connectionIds: ['a'] },
          { id: 'c', connectionIds: ['b'] },
        ],
        'a',
      );
      const minD = computeMinLocDistance(3);
      for (const seed of [1, 7, 42, 99, 12345, 987654321, 555, 91]) {
        const nodes = buildLayout(skel, seed);
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const d = Math.hypot(
              nodes[j].x - nodes[i].x,
              nodes[j].y - nodes[i].y,
            );
            // 10 % tolerance (×0.9) for repulsion convergence
            expect(d, `seed ${seed} ${nodes[i].id}↔${nodes[j].id}`).toBeGreaterThan(
              minD * 0.9,
            );
          }
        }
      }
    });

    it('keeps min distance with larger 6-location adventures', () => {
      const skel = makeSkeleton(
        [
          { id: 's' },
          { id: 'a', biome: 'forest', connectionIds: ['s'] },
          { id: 'b', biome: 'forest', connectionIds: ['s'] },
          { id: 'c', biome: 'water', connectionIds: ['a'] },
          { id: 'd', biome: 'mountain', connectionIds: ['b'] },
          { id: 'e', biome: 'urban', connectionIds: ['c'] },
        ],
        's',
      );
      const minD = computeMinLocDistance(6);
      for (const seed of [1, 42, 12345]) {
        const nodes = buildLayout(skel, seed);
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const d = Math.hypot(
              nodes[j].x - nodes[i].x,
              nodes[j].y - nodes[i].y,
            );
            expect(d, `seed ${seed} ${nodes[i].id}↔${nodes[j].id}`).toBeGreaterThan(
              minD * 0.85,
            );
          }
        }
      }
    });

    it('computeMinLocDistance scales down with count', () => {
      expect(computeMinLocDistance(3)).toBeGreaterThan(computeMinLocDistance(6));
      expect(computeMinLocDistance(6)).toBeGreaterThan(computeMinLocDistance(10));
      // floor 280
      expect(computeMinLocDistance(20)).toBeGreaterThanOrEqual(280);
      // cap MIN_LOC_DISTANCE = 480
      expect(computeMinLocDistance(1)).toBeLessThanOrEqual(480);
    });

    it('preserves the biome from the source location', () => {
      const skel = makeSkeleton(
        [
          { id: 'a', biome: 'plains' },
          { id: 'b', biome: 'forest', connectionIds: ['a'] },
          { id: 'c', biome: 'mountain', connectionIds: ['a'] },
        ],
        'a',
      );
      const nodes = buildLayout(skel, 1);
      expect(nodes.find((n) => n.id === 'a')!.biome).toBe('plains');
      expect(nodes.find((n) => n.id === 'b')!.biome).toBe('forest');
      expect(nodes.find((n) => n.id === 'c')!.biome).toBe('mountain');
    });
  });

  describe('edgePath', () => {
    it('produces an SVG Q-bezier string', () => {
      const a = { id: 'a', x: 100, y: 100, biome: 'plains' as const };
      const b = { id: 'b', x: 300, y: 100, biome: 'plains' as const };
      const d = edgePath(a, b);
      expect(d).toMatch(/^M 100 100 Q .* 300 100$/);
    });

    it('places endpoints at the location centers when locRadius=0', () => {
      const a = { id: 'a', x: 0, y: 0, biome: 'plains' as const };
      const b = { id: 'b', x: 100, y: 0, biome: 'plains' as const };
      const d = edgePath(a, b, 0);
      expect(d.startsWith('M 0 0 ')).toBe(true);
      expect(d.endsWith(' 100 0')).toBe(true);
    });

    it('moves endpoints inward by locRadius along the connecting axis', () => {
      const a = { id: 'a', x: 0, y: 0, biome: 'plains' as const };
      const b = { id: 'b', x: 100, y: 0, biome: 'plains' as const };
      const d = edgePath(a, b, 10);
      // start at (10,0), end at (90,0)
      expect(d.startsWith('M 10 0 ')).toBe(true);
      expect(d.endsWith(' 90 0')).toBe(true);
    });
  });
});
