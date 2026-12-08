/**
 * Pipe Routing — Engine
 *
 * Pure reducer. Generates a 4x4 grid where some cells form a path between
 * top-left and bottom-right. Each path cell has a target rotation; the
 * engine randomises starting rotations away from target. Player rotates
 * cells to match target. Submit checks how many path-cells are at target;
 * outcome based on percentage.
 *
 * Outcome:
 *   - all path cells correct → success
 *   - ≥75% path cells correct → partial
 *   - else → fail
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  PipeCell,
  PipeRoutingAction,
  PipeRoutingConfig,
  PipeRoutingDifficultyParams,
  PipeRoutingState,
  PipeShape,
  Rotation,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, PipeRoutingDifficultyParams> = {
  easy:   { gridSize: 5, timeMs: 60_000, targetPathLength: 10, minCorrectPathCells: 8 },
  medium: { gridSize: 5, timeMs: 60_000, targetPathLength: 15, minCorrectPathCells: 12 },
  hard:   { gridSize: 5, timeMs: 60_000, targetPathLength: 20, minCorrectPathCells: 16 },
};

export function getDifficultyParams(difficulty: DareDifficulty): PipeRoutingDifficultyParams {
  return PARAMS[difficulty];
}

/**
 * Random walk from (0,0) that tries to reach `targetLength` cells without
 * revisiting any. Uses a Warnsdorff-style heuristic — prefer the next cell
 * with the FEWEST free neighbors — which empirically tends to find long
 * self-avoiding paths. If the walk dead-ends short, the result is just shorter.
 */
function generatePath(size: number, targetLength: number, rng: Rng): Array<[number, number]> {
  const path: Array<[number, number]> = [[0, 0]];
  const visited = new Set<string>(['0,0']);
  let r = 0;
  let c = 0;

  const dirs: ReadonlyArray<[number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  while (path.length < targetLength) {
    // Score candidate next cells by their own count of unvisited neighbors.
    const candidates: Array<{ r: number; c: number; free: number }> = [];
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      if (visited.has(`${nr},${nc}`)) continue;
      let free = 0;
      for (const [ddr, ddc] of dirs) {
        const nnr = nr + ddr;
        const nnc = nc + ddc;
        if (nnr < 0 || nnr >= size || nnc < 0 || nnc >= size) continue;
        if (visited.has(`${nnr},${nnc}`)) continue;
        free++;
      }
      candidates.push({ r: nr, c: nc, free });
    }
    if (candidates.length === 0) break; // dead end

    // Sort by fewest free neighbors first, then pick uniformly among ties.
    candidates.sort((a, b) => a.free - b.free);
    const minFree = candidates[0]!.free;
    const top = candidates.filter((x) => x.free === minFree);
    const pick = top[Math.floor(rng() * top.length)]!;
    r = pick.r;
    c = pick.c;
    path.push([r, c]);
    visited.add(`${r},${c}`);
  }
  return path;
}

/** Compute target rotation for each path cell based on neighbours. */
function computeTargetRotations(path: Array<[number, number]>): Map<string, { shape: PipeShape; rotation: Rotation }> {
  const map = new Map<string, { shape: PipeShape; rotation: Rotation }>();
  for (let i = 0; i < path.length; i++) {
    const [r, c] = path[i]!;
    const prev = i > 0 ? path[i - 1]! : null;
    const next = i < path.length - 1 ? path[i + 1]! : null;
    const dirIn = prev ? cellDir(prev, [r, c]) : null;
    const dirOut = next ? cellDir([r, c], next) : null;
    map.set(`${r},${c}`, deriveSegment(dirIn, dirOut));
  }
  return map;
}

type Dir = 'N' | 'S' | 'E' | 'W';
function cellDir(from: [number, number], to: [number, number]): Dir {
  const [fr, fc] = from;
  const [tr, tc] = to;
  if (tr > fr) return 'S';
  if (tr < fr) return 'N';
  if (tc > fc) return 'E';
  return 'W';
}

/**
 * Map a pipe's in-and-out movement directions to (shape, rotation), where
 * rotation matches the visual rendering in PipeRoutingGame.tsx:
 *
 *   Straight at rotation 0 = horizontal bar (W↔E)
 *   Straight at rotation 1 = vertical bar  (N↔S, achieved by CSS rotate(90deg))
 *
 *   Elbow at rotation 0 = line down + line right (connects S and E sides)
 *   Elbow at rotation 1 = line down + line left  (S and W)
 *   Elbow at rotation 2 = line up   + line left  (N and W)
 *   Elbow at rotation 3 = line up   + line right (N and E)
 *
 * `dirIn` is the movement direction INTO this cell (so `dirIn='N'` means the
 * pipe enters via the cell's SOUTH side), `dirOut` the movement direction
 * OUT of this cell (so `dirOut='E'` means it leaves via the EAST side).
 */
function deriveSegment(dirIn: Dir | null, dirOut: Dir | null): { shape: PipeShape; rotation: Rotation } {
  // Terminal cells (start/end of path) — orient straight along the lone connection.
  if (!dirIn) {
    return { shape: 'straight', rotation: dirOut === 'S' || dirOut === 'N' ? 1 : 0 };
  }
  if (!dirOut) {
    return { shape: 'straight', rotation: dirIn === 'S' || dirIn === 'N' ? 1 : 0 };
  }
  // Middle cells, no turn — path passes straight through.
  if (dirIn === dirOut) {
    return { shape: 'straight', rotation: dirIn === 'S' || dirIn === 'N' ? 1 : 0 };
  }
  // Elbow turns — connects two non-opposite sides of the cell.
  if ((dirIn === 'N' && dirOut === 'E') || (dirIn === 'W' && dirOut === 'S')) return { shape: 'elbow', rotation: 0 };
  if ((dirIn === 'E' && dirOut === 'S') || (dirIn === 'N' && dirOut === 'W')) return { shape: 'elbow', rotation: 1 };
  if ((dirIn === 'E' && dirOut === 'N') || (dirIn === 'S' && dirOut === 'W')) return { shape: 'elbow', rotation: 2 };
  if ((dirIn === 'S' && dirOut === 'E') || (dirIn === 'W' && dirOut === 'N')) return { shape: 'elbow', rotation: 3 };
  return { shape: 'straight', rotation: 0 };
}

export function generateGrid(size: number, targetPathLength: number, rng: Rng): PipeCell[][] {
  const path = generatePath(size, targetPathLength, rng);
  const targets = computeTargetRotations(path);
  const startKey = `${path[0]![0]},${path[0]![1]}`;
  const endKey = `${path[path.length - 1]![0]},${path[path.length - 1]![1]}`;
  const grid: PipeCell[][] = [];
  for (let r = 0; r < size; r++) {
    const row: PipeCell[] = [];
    for (let c = 0; c < size; c++) {
      const key = `${r},${c}`;
      const t = targets.get(key);
      if (t) {
        // Shuffle starting rotation away from target. Straight pipes are
        // 180°-symmetric (target+2 looks identical to target) → only pick +1
        // or +3 so the visual is GUARANTEED to be wrong. Elbows can use any
        // non-zero offset since all 4 rotations are visually distinct.
        const offset =
          t.shape === 'straight'
            ? (rng() < 0.5 ? 1 : 3)
            : 1 + Math.floor(rng() * 3); // 1, 2, or 3
        const startRot = (((t.rotation + offset) % 4) as Rotation);
        row.push({
          shape: t.shape,
          rotation: startRot,
          targetRotation: t.rotation,
          isOnPath: true,
          isStart: key === startKey,
          isEnd: key === endKey,
        });
      } else {
        row.push({
          shape: 'empty',
          rotation: 0,
          targetRotation: 0,
          isOnPath: false,
          isStart: false,
          isEnd: false,
        });
      }
    }
    grid.push(row);
  }
  return grid;
}

export function createInitialState(): PipeRoutingState {
  return {
    phase: 'idle',
    difficulty: 'easy',
    cells: [],
    startedAt: 0,
    result: null,
  };
}

/**
 * A pipe-cell is "correct" if its current orientation visually matches the
 * target. Straight pipes are 180°-symmetric (rotation 0/2 are both horizontal,
 * 1/3 both vertical) → compare modulo 2. Elbows are NOT symmetric — strict
 * equality.
 */
export function isCellCorrect(cell: PipeCell): boolean {
  if (!cell.isOnPath) return false;
  if (cell.shape === 'straight') {
    return cell.rotation % 2 === cell.targetRotation % 2;
  }
  return cell.rotation === cell.targetRotation;
}

function countCorrectPathCells(cells: PipeCell[][]): { correct: number; total: number } {
  let correct = 0;
  let total = 0;
  for (const row of cells) {
    for (const cell of row) {
      if (cell.isOnPath) {
        total++;
        if (isCellCorrect(cell)) correct++;
      }
    }
  }
  return { correct, total };
}

function resolveOutcome(state: PipeRoutingState, params: PipeRoutingDifficultyParams): MiniGameResult {
  const { correct, total } = countCorrectPathCells(state.cells);
  const metadata = { correctInputs: correct, totalInputs: total };
  if (correct === total && total > 0) return { outcome: 'success', metadata };
  if (correct >= params.minCorrectPathCells) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

export function reduce(state: PipeRoutingState, action: PipeRoutingAction): PipeRoutingState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const cells = generateGrid(params.gridSize, params.targetPathLength, rng);
      return {
        phase: 'playing',
        difficulty: action.config.difficulty,
        cells,
        startedAt: action.nowMs,
        result: null,
      };
    }

    case 'rotate': {
      if (state.phase !== 'playing') return state;
      const cells = state.cells.map((row, r) =>
        row.map((cell, c) => {
          if (r === action.row && c === action.col && cell.isOnPath) {
            return { ...cell, rotation: ((cell.rotation + 1) % 4) as Rotation };
          }
          return cell;
        }),
      );
      return { ...state, cells };
    }

    case 'submit': {
      if (state.phase !== 'playing') return state;
      const params = getDifficultyParams(state.difficulty);
      const final = { ...state, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final, params) };
    }

    case 'timeout':
    case 'cancel': {
      if (state.phase === 'done') return state;
      const params = getDifficultyParams(state.difficulty);
      const final = { ...state, phase: 'done' as const };
      return { ...final, result: resolveOutcome(final, params) };
    }

    case 'reset':
      return createInitialState();

    default: {
      const _exhaustive: never = action;
      void _exhaustive;
      return state;
    }
  }
}
