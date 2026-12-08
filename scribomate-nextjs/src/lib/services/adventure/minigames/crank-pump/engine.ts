/**
 * Crank Pump — Engine
 *
 * Pure reducer. UI drives an animation tick (~60Hz via RAF) which advances
 * time and decays energy. Player taps to add energy. Engine accumulates
 * time spent inside the CURRENT stage's band; when it hits holdMsPerStage,
 * the engine advances to the next stage (with a different band position)
 * and the accumulator resets. All stages cleared → success.
 *
 * Outcome:
 *   - all stages cleared, never overheated → success
 *   - ≥ 1 stage cleared by cancel/finish     → partial
 *   - 0 stages cleared                       → fail
 *   - overheated at any point                → fail immediately
 */

import { seededRng, type Rng } from '@/lib/services/adventure/diceRoller';
import type {
  CrankPumpAction,
  CrankPumpBand,
  CrankPumpDifficultyParams,
  CrankPumpState,
} from './types';
import type { DareDifficulty, MiniGameResult } from '@/shared/types/adventure.types';

const PARAMS: Record<DareDifficulty, CrankPumpDifficultyParams> = {
  easy:   { stagesTotal: 2, holdMsPerStage: 3000, bandWidth: 0.22, tapBoost: 0.12, decayPerSec: 0.30, overheatLevel: 0.95 },
  medium: { stagesTotal: 4, holdMsPerStage: 3000, bandWidth: 0.18, tapBoost: 0.10, decayPerSec: 0.35, overheatLevel: 0.92 },
  hard:   { stagesTotal: 6, holdMsPerStage: 3000, bandWidth: 0.14, tapBoost: 0.08, decayPerSec: 0.40, overheatLevel: 0.90 },
};

export function getDifficultyParams(difficulty: DareDifficulty): CrankPumpDifficultyParams {
  return PARAMS[difficulty];
}

/**
 * Generate `count` band positions with non-trivial spacing between
 * consecutive bands so each stage transition forces a re-adjust.
 * - bandMin in [0.15, 0.55] keeps bandMax ≤ 0.55 + bandWidth ≤ 0.77, well
 *   below the lowest overheat threshold (0.90) → no instant-overheat trap
 *   when energy is at top of a band as the stage flips.
 * - Consecutive bands differ in bandMin by ≥ 0.15 (best-effort, falls
 *   back to unconstrained pick after 200 tries).
 */
export function generateBands(count: number, width: number, rng: Rng): CrankPumpBand[] {
  const minBandMin = 0.15;
  const maxBandMin = 0.55;
  const minStepBetween = 0.15;
  const out: CrankPumpBand[] = [];
  let attempts = 0;
  while (out.length < count && attempts < count * 200) {
    const candidate = minBandMin + rng() * (maxBandMin - minBandMin);
    const prev = out[out.length - 1];
    if (!prev || Math.abs(prev.bandMin - candidate) >= minStepBetween) {
      out.push({ bandMin: candidate, bandMax: candidate + width });
    }
    attempts++;
  }
  while (out.length < count) {
    const candidate = minBandMin + rng() * (maxBandMin - minBandMin);
    out.push({ bandMin: candidate, bandMax: candidate + width });
  }
  return out;
}

export function createInitialState(): CrankPumpState {
  return {
    phase: 'idle',
    difficulty: 'easy',
    energy: 0,
    stages: [],
    currentStageIndex: 0,
    stagesCompleted: 0,
    inBandMs: 0,
    lastTickAt: 0,
    overheated: false,
    result: null,
  };
}

function resolveOutcome(state: CrankPumpState, params: CrankPumpDifficultyParams): MiniGameResult {
  const metadata = {
    timeUsedMs: Math.round(state.inBandMs),
    correctInputs: state.stagesCompleted,
    totalInputs: params.stagesTotal,
  };
  if (state.overheated) return { outcome: 'fail', metadata };
  if (state.stagesCompleted >= params.stagesTotal) return { outcome: 'success', metadata };
  if (state.stagesCompleted >= 1) return { outcome: 'partial', metadata };
  return { outcome: 'fail', metadata };
}

/** Apply decay + accumulate in-band time between lastTickAt and nowMs. */
function advanceTime(state: CrankPumpState, params: CrankPumpDifficultyParams, nowMs: number): CrankPumpState {
  const dt = nowMs - state.lastTickAt;
  if (dt <= 0) return state;
  const energy = Math.max(0, state.energy - params.decayPerSec * (dt / 1000));
  const stage = state.stages[state.currentStageIndex];
  const inBand = !!stage && energy >= stage.bandMin && energy <= stage.bandMax;
  const inBandMs = state.inBandMs + (inBand ? dt : 0);
  return { ...state, energy, inBandMs, lastTickAt: nowMs };
}

/**
 * If the current stage's hold is complete, advance to the next stage (or
 * finish the game). Resets inBandMs for the new stage; keeps energy as-is
 * so the player feels continuity through the band shift.
 */
function maybeAdvanceStage(state: CrankPumpState, params: CrankPumpDifficultyParams): CrankPumpState {
  if (state.inBandMs < params.holdMsPerStage) return state;
  const newStagesCompleted = state.stagesCompleted + 1;
  if (newStagesCompleted >= params.stagesTotal) {
    const final: CrankPumpState = {
      ...state,
      stagesCompleted: newStagesCompleted,
      currentStageIndex: newStagesCompleted,
      phase: 'done',
    };
    return { ...final, result: resolveOutcome(final, params) };
  }
  return {
    ...state,
    currentStageIndex: state.currentStageIndex + 1,
    stagesCompleted: newStagesCompleted,
    inBandMs: 0,
  };
}

export function reduce(state: CrankPumpState, action: CrankPumpAction): CrankPumpState {
  switch (action.type) {
    case 'start': {
      const params = getDifficultyParams(action.config.difficulty);
      const rng = action.config.seed !== undefined ? seededRng(action.config.seed) : Math.random;
      const stages = generateBands(params.stagesTotal, params.bandWidth, rng);
      return {
        phase: 'pumping',
        difficulty: action.config.difficulty,
        energy: 0.30, // start below first band
        stages,
        currentStageIndex: 0,
        stagesCompleted: 0,
        inBandMs: 0,
        lastTickAt: action.nowMs,
        overheated: false,
        result: null,
      };
    }

    case 'tick': {
      if (state.phase !== 'pumping') return state;
      const params = getDifficultyParams(state.difficulty);
      const advanced = advanceTime(state, params, action.nowMs);
      return maybeAdvanceStage(advanced, params);
    }

    case 'tap': {
      if (state.phase !== 'pumping') return state;
      const params = getDifficultyParams(state.difficulty);
      const advanced = advanceTime(state, params, action.nowMs);
      const boosted = Math.min(1, advanced.energy + params.tapBoost);
      if (boosted >= params.overheatLevel) {
        const final = { ...advanced, energy: boosted, overheated: true, phase: 'done' as const };
        return { ...final, result: resolveOutcome(final, params) };
      }
      // Re-evaluate in-band against the now-current energy (the tap may have
      // moved us into or out of the band mid-tick). The accumulator already
      // got its slice from advanceTime — we just update energy.
      return { ...advanced, energy: boosted };
    }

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
