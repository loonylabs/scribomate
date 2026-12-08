/**
 * mapLayout — pure layout helpers for AdventureLocationMap.
 *
 * Algorithm:
 *   - BFS distance from startLocationId along connectionIds → ring index
 *   - Biome cluster → angular sector (evenly distributed around 2π)
 *   - Position: concentric ring × sector angle + deterministic jitter
 *   - Portrait stretch: x*0.78, y*1.15
 *   - Clamp to the safe inset against the map edge
 *
 * Voronoi partition for biome regions:
 *   - Real seeds (locations) + 3 phantom seeds per biome, radially away from
 *     the centre → territories grow towards neighbouring biomes, not the edge
 *   - Cells grouped by biome → a shared fill merges them visually
 */

import type { AdventureLocation, AdventureSkeleton, Biome } from '@/shared/types/adventure.types';

export const MAP_W = 900;
export const MAP_H = 1300;
export const PAD_X = 130;
export const PAD_TOP = 90;
export const PAD_BOTTOM = 110;
/**
 * Maximum viewBox distance between two locations (cap for repulsion).
 * With few locations this value applies; with many it is scaled down via
 * computeMinLocDistance(n) so that all of them fit into the safe inset.
 */
export const MIN_LOC_DISTANCE = 480;

/**
 * Minimum distance between two locations — depends on the location count.
 * Heuristic: equal area per node with a 1.3× buffer, capped at
 * MIN_LOC_DISTANCE so small maps feel "airy", and floored at 280 so
 * locations do not run into each other on maps with 8+ locations.
 */
export function computeMinLocDistance(locationCount: number): number {
  const safeArea = (MAP_W - 2 * PAD_X) * (MAP_H - PAD_TOP - PAD_BOTTOM);
  const fromArea = Math.sqrt(safeArea / Math.max(1, locationCount)) * 1.3;
  return Math.max(280, Math.min(MIN_LOC_DISTANCE, fromArea));
}

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  biome: Biome;
}

export interface VoronoiCell {
  biome: Biome;
  path: string;
}

/** Deterministic PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable hash for string → positive int (for the PRNG seed). */
export function hashStringToInt(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h) || 1;
}

/**
 * Bidirectional BFS distances from startId along connectionIds.
 * Locations without a path to the start location get distance 0 (fallback).
 */
export function bfsDistances(skeleton: AdventureSkeleton): Record<string, number> {
  const adj: Record<string, string[]> = {};
  // Pass 1: declare every node's adjacency from its own connectionIds
  for (const loc of skeleton.locations) {
    adj[loc.id] = loc.connectionIds.slice();
  }
  // Pass 2: add reverse edges so adjacency is symmetric even if the build
  // declared the connection only one-way.
  for (const loc of skeleton.locations) {
    for (const n of loc.connectionIds) {
      adj[n] ??= [];
      if (!adj[n].includes(loc.id)) adj[n].push(loc.id);
    }
  }
  const dist: Record<string, number> = { [skeleton.startLocationId]: 0 };
  const queue: string[] = [skeleton.startLocationId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of adj[cur] ?? []) {
      if (dist[n] === undefined) {
        dist[n] = dist[cur] + 1;
        queue.push(n);
      }
    }
  }
  for (const loc of skeleton.locations) {
    if (dist[loc.id] === undefined) dist[loc.id] = 0;
  }
  return dist;
}

/**
 * Main layout: BFS ring × biome sector, deterministic via seed.
 * The start location is pinned to the map centre. Other locations are
 * clamp-bounded → guaranteed within [PAD_X, W-PAD_X] × [PAD_TOP, H-PAD_BOTTOM].
 */
export function buildLayout(skeleton: AdventureSkeleton, seed: number): LayoutNode[] {
  const rand = mulberry32(seed);
  const cx = MAP_W / 2;
  const cy = MAP_H / 2;
  const startId = skeleton.startLocationId;
  const dist = bfsDistances(skeleton);
  const maxDist = Math.max(1, ...Object.values(dist));

  const biomeGroups: Record<string, AdventureLocation[]> = {};
  for (const loc of skeleton.locations) {
    (biomeGroups[loc.biome] = biomeGroups[loc.biome] || []).push(loc);
  }
  const biomes = Object.keys(biomeGroups);
  const sectorSize = (Math.PI * 2) / Math.max(1, biomes.length);
  const biomeBaseAngle: Record<string, number> = {};
  biomes.forEach((b, i) => {
    biomeBaseAngle[b] = i * sectorSize + sectorSize / 2 + rand() * 0.3;
  });

  // 1) Initial placement: angle from the biome sector, radius from BFS distance
  //    — but the radius is bounded by a boundary ellipse instead of a hard clamp.
  //    That way a location always lies inside the safe inset without being
  //    pushed back towards the centre.
  const xStretch = 0.78;
  const yStretch = 1.15;
  const safeAx = MAP_W / 2 - PAD_X;
  const safeAy = Math.min(MAP_H / 2 - PAD_TOP, MAP_H / 2 - PAD_BOTTOM);
  const nodes: LayoutNode[] = [];
  for (const loc of skeleton.locations) {
    if (loc.id === startId) {
      nodes.push({ id: loc.id, x: cx, y: cy, biome: loc.biome });
      continue;
    }
    const group = biomeGroups[loc.biome];
    const groupSize = group.length;
    const idxInGroup = group.indexOf(loc);
    const localOffset =
      groupSize > 1
        ? (idxInGroup / (groupSize - 1) - 0.5) * sectorSize * 0.7
        : 0;
    const angle = biomeBaseAngle[loc.biome] + localOffset + (rand() - 0.5) * 0.15;
    const desiredR = 250 + (dist[loc.id] / Math.max(1, maxDist)) * 380 + (rand() - 0.5) * 60;
    // Max radius for this angle, so the position lands on the safe-inset ellipse edge
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const eX = (cosA * xStretch) / safeAx;
    const eY = (sinA * yStretch) / safeAy;
    const denom = Math.sqrt(eX * eX + eY * eY) || 1;
    const boundaryR = 1 / denom;
    const ringR = Math.min(desiredR, boundaryR * 0.95);
    const x = cx + cosA * ringR * xStretch;
    const y = cy + sinA * ringR * yStretch;
    nodes.push({ id: loc.id, x, y, biome: loc.biome });
  }

  // 2) Repulsion pass: no two locations may be closer than minD.
  //    minD adapts to the location count (480 for 3, ~340 for 8). The start
  //    stays fixed; other locations push each other away.
  //    Up to 60 iterations, usually converges in <20.
  const minD = computeMinLocDistance(skeleton.locations.length);
  for (let iter = 0; iter < 60; iter++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= minD || d < 0.001) continue;
        const push = (minD - d) / 2 + 0.5;
        const ux = dx / d;
        const uy = dy / d;
        if (a.id !== startId) {
          a.x -= ux * push;
          a.y -= uy * push;
        }
        if (b.id !== startId) {
          b.x += ux * push;
          b.y += uy * push;
        }
        // if the start is one side of the pair, push twice so the movement is effective
        if (a.id === startId && b.id !== startId) {
          b.x += ux * push;
          b.y += uy * push;
        }
        if (b.id === startId && a.id !== startId) {
          a.x -= ux * push;
          a.y -= uy * push;
        }
        moved = true;
      }
    }
    // Clamp after every iteration as a safety net (in case repulsion pushes past the edge)
    for (const n of nodes) {
      if (n.id === startId) continue;
      n.x = Math.max(PAD_X, Math.min(MAP_W - PAD_X, n.x));
      n.y = Math.max(PAD_TOP, Math.min(MAP_H - PAD_BOTTOM, n.y));
    }
    if (!moved) break;
  }

  return nodes;
}

/**
 * Voronoi cells for the biome layer. Uses d3-delaunay via dynamic import
 * — the caller must be async. Phantom seeds per biome centroid make
 * territories expand towards neighbouring biomes.
 */
export async function buildVoronoiCells(nodes: LayoutNode[]): Promise<VoronoiCell[]> {
  const d3 = await import('d3-delaunay');
  const cx = MAP_W / 2;
  const cy = MAP_H / 2;

  const groups: Record<string, LayoutNode[]> = {};
  for (const n of nodes) {
    (groups[n.biome] = groups[n.biome] || []).push(n);
  }

  type Seed = { x: number; y: number; biome: Biome };
  const seeds: Seed[] = nodes.map((n) => ({ x: n.x, y: n.y, biome: n.biome }));

  const OUTWARD = 160;
  const SIDEWAYS = 130;
  for (const [biomeKey, pts] of Object.entries(groups)) {
    const biome = biomeKey as Biome;
    const bx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const by = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const dx = bx - cx;
    const dy = by - cy;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;
    seeds.push({ x: bx + ux * OUTWARD, y: by + uy * OUTWARD, biome });
    seeds.push({
      x: bx + ux * OUTWARD * 0.6 + px * SIDEWAYS,
      y: by + uy * OUTWARD * 0.6 + py * SIDEWAYS,
      biome,
    });
    seeds.push({
      x: bx + ux * OUTWARD * 0.6 - px * SIDEWAYS,
      y: by + uy * OUTWARD * 0.6 - py * SIDEWAYS,
      biome,
    });
  }

  const delaunay = d3.Delaunay.from(
    seeds,
    (s) => s.x,
    (s) => s.y,
  );
  const voronoi = delaunay.voronoi([0, 0, MAP_W, MAP_H]);

  const cells: VoronoiCell[] = [];
  seeds.forEach((s, i) => {
    const poly = voronoi.cellPolygon(i);
    if (!poly || poly.length < 3) return;
    const d =
      'M ' +
      poly.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L ') +
      ' Z';
    cells.push({ biome: s.biome, path: d });
  });
  return cells;
}

/** Bezier path between two locations with perpendicular bowing. */
export function edgePath(a: LayoutNode, b: LayoutNode, locRadius = 0): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const ax = a.x + ux * locRadius;
  const ay = a.y + uy * locRadius;
  const bx = b.x - ux * locRadius;
  const by = b.y - uy * locRadius;
  const px = -uy;
  const py = ux;
  const mx = (ax + bx) / 2 + px * (len * 0.08);
  const my = (ay + by) / 2 + py * (len * 0.08);
  return `M ${ax} ${ay} Q ${mx} ${my} ${bx} ${by}`;
}
