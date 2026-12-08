/**
 * Pipe Routing — Engine Types
 *
 * Class A spatial grid game. 5×5 grid with rotatable pipe segments.
 * Tap a piece to rotate 90°. Connect Start↔End before time runs out.
 *
 * Simplification: rather than full pipe-flow simulation, the engine
 * generates a canonical solution path of `targetPathLength` cells and
 * stores the correct rotation per path cell; the player must reach the
 * same orientation in each. Path start is always (0,0); path end is
 * wherever the random walk terminates — `isStart`/`isEnd` flags on each
 * cell tell the UI where to draw the S/E markers.
 */

import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

export type PipeRoutingPhase = 'idle' | 'playing' | 'done';

export type Rotation = 0 | 1 | 2 | 3; // 0=0°, 1=90°, 2=180°, 3=270°
export type PipeShape = 'empty' | 'straight' | 'elbow' | 'cross';

export interface PipeCell {
  shape: PipeShape;
  rotation: Rotation;
  /** Target rotation (the solved state). Hidden from player. */
  targetRotation: Rotation;
  /** Whether this cell is part of the solution path (so we score it). */
  isOnPath: boolean;
  /** True for the very first cell on the path. */
  isStart: boolean;
  /** True for the last cell on the path. */
  isEnd: boolean;
}

export interface PipeRoutingConfig {
  difficulty: DareDifficulty;
  seed?: number;
}

export interface PipeRoutingDifficultyParams {
  gridSize: number;
  /** Time limit in ms. */
  timeMs: number;
  /** Desired path length (best-effort; random walk may fall short). */
  targetPathLength: number;
  /** How many path-cells must be correctly oriented for partial credit. */
  minCorrectPathCells: number;
}

export interface PipeRoutingState {
  phase: PipeRoutingPhase;
  difficulty: DareDifficulty;
  cells: PipeCell[][];
  /** Time remaining at start phase (informational). */
  startedAt: number;
  result: MiniGameResult | null;
}

export type PipeRoutingAction =
  | { type: 'start'; config: PipeRoutingConfig; nowMs: number }
  | { type: 'rotate'; row: number; col: number }
  | { type: 'submit'; nowMs: number }
  | { type: 'timeout' }
  | { type: 'cancel' }
  | { type: 'reset' };
