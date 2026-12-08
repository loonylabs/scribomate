/**
 * Pipe Routing — Engine Tests
 */

import { describe, it, expect } from 'vitest';
import {
  createInitialState,
  generateGrid,
  getDifficultyParams,
  reduce,
} from '@/lib/services/adventure/minigames/pipe-routing/engine';
import { seededRng } from '@/lib/services/adventure/diceRoller';

describe('Pipe Routing — engine', () => {
  describe('difficulty params', () => {
    it.each([
      ['easy',   { gridSize: 5, timeMs: 60_000, targetPathLength: 10, minCorrectPathCells: 8 }],
      ['medium', { gridSize: 5, timeMs: 60_000, targetPathLength: 15, minCorrectPathCells: 12 }],
      ['hard',   { gridSize: 5, timeMs: 60_000, targetPathLength: 20, minCorrectPathCells: 16 }],
    ] as const)('returns canonical params for %s', (diff, expected) => {
      expect(getDifficultyParams(diff)).toEqual(expected);
    });
  });

  describe('generateGrid', () => {
    it('deterministic with seed', () => {
      const a = generateGrid(5, 15, seededRng(7));
      const b = generateGrid(5, 15, seededRng(7));
      expect(a).toEqual(b);
    });
    it('respects targetPathLength (best-effort)', () => {
      const grid = generateGrid(5, 15, seededRng(7));
      let pathCells = 0;
      grid.forEach((row) => row.forEach((c) => { if (c.isOnPath) pathCells++; }));
      // Warnsdorff-style walk should comfortably hit the target in a 5x5 (max 25 cells).
      expect(pathCells).toBeGreaterThanOrEqual(15);
    });
    it('no path cell starts in a visually-correct orientation', () => {
      // Across many seeds, every freshly generated grid must have ZERO path
      // cells already in their visual-correct rotation. Especially important
      // for straight pipes (180°-symmetric — target+2 looks identical to target).
      for (let seed = 0; seed < 50; seed++) {
        const grid = generateGrid(5, 15, seededRng(seed));
        for (const row of grid) {
          for (const cell of row) {
            if (!cell.isOnPath) continue;
            const visuallyCorrect =
              cell.shape === 'straight'
                ? cell.rotation % 2 === cell.targetRotation % 2
                : cell.rotation === cell.targetRotation;
            expect(visuallyCorrect).toBe(false);
          }
        }
      }
    });

    it('marks exactly one start cell at (0,0) and one end cell at the path tail', () => {
      const grid = generateGrid(5, 15, seededRng(7));
      const starts: Array<[number, number]> = [];
      const ends: Array<[number, number]> = [];
      grid.forEach((row, r) => row.forEach((c, cIdx) => {
        if (c.isStart) starts.push([r, cIdx]);
        if (c.isEnd) ends.push([r, cIdx]);
      }));
      expect(starts).toEqual([[0, 0]]);
      expect(ends.length).toBe(1);
      // Every path cell must NOT be marked both start AND end (unless degenerate).
      expect(grid.flat().filter((c) => c.isStart && c.isEnd).length).toBeLessThanOrEqual(1);
    });
  });

  describe('reducer', () => {
    function startEasy() {
      return reduce(createInitialState(), {
        type: 'start',
        config: { difficulty: 'easy', seed: 7 },
        nowMs: 0,
      });
    }

    it('start initialises grid + playing phase', () => {
      const s = startEasy();
      expect(s.phase).toBe('playing');
      expect(s.cells.length).toBe(5);
    });

    it('rotate advances by 90°', () => {
      let s = startEasy();
      // find a path cell
      const cell = s.cells.flat().find((c) => c.isOnPath);
      if (!cell) throw new Error('no path cell?');
      const r = s.cells.findIndex((row) => row.some((c) => c === cell));
      const c = s.cells[r]!.findIndex((c) => c === cell);
      const initial = s.cells[r]![c]!.rotation;
      s = reduce(s, { type: 'rotate', row: r, col: c });
      expect(s.cells[r]![c]!.rotation).toBe((initial + 1) % 4);
    });

    it('submit with mostly-wrong rotations → fail', () => {
      let s = startEasy();
      s = reduce(s, { type: 'submit', nowMs: 1000 });
      expect(s.phase).toBe('done');
      // Most rotations won't match target by chance
      expect(['fail', 'partial']).toContain(s.result?.outcome);
    });

    it('submit after solving all path cells → success', () => {
      let s = startEasy();
      // brute-force solve by rotating each path cell to its target
      const newCells = s.cells.map((row) =>
        row.map((cell) => (cell.isOnPath ? { ...cell, rotation: cell.targetRotation } : cell)),
      );
      s = { ...s, cells: newCells };
      s = reduce(s, { type: 'submit', nowMs: 1000 });
      expect(s.result?.outcome).toBe('success');
    });

    it('straight pipes count as correct in either of their 2 symmetric orientations', () => {
      let s = startEasy();
      // Rotate every straight pipe to (targetRotation + 2) mod 4 — visually
      // identical (180° flip). Elbows stay at the exact target.
      const newCells = s.cells.map((row) =>
        row.map((cell) => {
          if (!cell.isOnPath) return cell;
          if (cell.shape === 'straight') {
            return { ...cell, rotation: (((cell.targetRotation + 2) % 4) as 0 | 1 | 2 | 3) };
          }
          return { ...cell, rotation: cell.targetRotation };
        }),
      );
      s = { ...s, cells: newCells };
      s = reduce(s, { type: 'submit', nowMs: 1000 });
      expect(s.result?.outcome).toBe('success');
    });

    it('timeout fails the round', () => {
      let s = startEasy();
      s = reduce(s, { type: 'timeout' });
      expect(s.phase).toBe('done');
    });
  });
});
