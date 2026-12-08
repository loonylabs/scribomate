/**
 * Property-test for the Adventure Build pipeline credit estimator.
 *
 * Bug class this test catches:
 *   `adventure-reservation-drift` — parent pipeline pre-reserves credits
 *   based on default tier models while spawn-path uses possibly different
 *   models. The estimate MUST cover the worst-case sum of every child the
 *   executePipeline spawns, INCLUDING the maximal retry path.
 *
 * Property under test:
 *   estimate ≥ Σ worst-case(child) for the maximal retry path.
 *
 * Validation runs in code (skeletonValidator.ts) — no LLM call, no
 * reservation. Retry strategy is phase-aware (deepestPhaseToRetry): a
 * beats-phase deadlock forces a full re-roll of all 6 downstream passes;
 * a cast-phase deadlock re-rolls cast + map + items + interactables + self;
 * etc. The estimate must cover the most expensive scenario — every retry
 * hitting a beats-phase deadlock.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MOCK_MODELS } from '../../../helpers/test-models';

const TIER_MODELS: Record<string, string> = MOCK_MODELS;
const PRICE_TABLE: Record<string, number> = {
  [MOCK_MODELS.superBudget]: 0.30,
  [MOCK_MODELS.allround]: 3,
  [MOCK_MODELS.premium]: 12,
};

const mockGetModelCost = vi.fn(async (model: string) => ({
  costPerMillionInputTokens: 0.5,
  costPerMillionOutputTokens: PRICE_TABLE[model] ?? 5,
}));

const mockGetDefaultModelForTier = vi.fn(async (modelType: string, tier: string) => {
  if (modelType !== 'llm') return null;
  return TIER_MODELS[tier] ?? null;
});

vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(() => ({
    getModelCost: mockGetModelCost,
    getDefaultModelForTier: mockGetDefaultModelForTier,
  })),
}));

import { estimateAdventureBuildCredits } from '@/lib/services/jobs/orchestrators/AdventureBuildPipelineOrchestrator';
import { calculateWorstCaseCredits } from '@/lib/services/jobs/creditReservation';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { UseCase } from '@/shared/config/model-availability.config';

const USE_CASES = {
  beats: 'adventure-build-beats',
  cast: 'adventure-build-cast',
  map: 'adventure-build-map',
  items: 'adventure-build-items',
  interactables: 'adventure-build-interactables',
  dares: 'adventure-build-dares',
  self: 'adventure-build-self',
  intro: 'adventure-build-intro',
} as const;

// Keep in sync with the constant in AdventureBuildPipelineOrchestrator.
// Currently 1 — post-split stochastic 1-off floor misses benefit from a
// single re-roll without burning unwinnable cases.
const MAX_VALIDATE_RETRIES = 1;

beforeEach(() => {
  mockGetModelCost.mockClear();
});

async function worstCaseFor(uc: UseCase): Promise<number> {
  return calculateWorstCaseCredits(uc, await resolveModelForUseCase(uc, undefined));
}

describe('estimateAdventureBuildCredits — property: estimate covers worst-case spawn path', () => {
  it('estimate ≥ Σ happy-path child worst-cases (7 structural + 1 intro = 8 phases)', async () => {
    const estimate = await estimateAdventureBuildCredits();

    const happyPath =
      (await worstCaseFor(USE_CASES.beats)) +
      (await worstCaseFor(USE_CASES.cast)) +
      (await worstCaseFor(USE_CASES.map)) +
      (await worstCaseFor(USE_CASES.items)) +
      (await worstCaseFor(USE_CASES.interactables)) +
      (await worstCaseFor(USE_CASES.dares)) +
      (await worstCaseFor(USE_CASES.self)) +
      (await worstCaseFor(USE_CASES.intro));

    expect(estimate).toBeGreaterThanOrEqual(happyPath);
  });

  it('estimate ≥ Σ worst-case retry path (every retry re-rolls 7 structural passes; intro runs once)', async () => {
    const estimate = await estimateAdventureBuildCredits();

    const beats = await worstCaseFor(USE_CASES.beats);
    const cast = await worstCaseFor(USE_CASES.cast);
    const map = await worstCaseFor(USE_CASES.map);
    const items = await worstCaseFor(USE_CASES.items);
    const interactables = await worstCaseFor(USE_CASES.interactables);
    const dares = await worstCaseFor(USE_CASES.dares);
    const self = await worstCaseFor(USE_CASES.self);
    const intro = await worstCaseFor(USE_CASES.intro);

    // 2026-05-17 split: 7 structural passes (added `dares` between
    // interactables and self). Worst-case: every retry hits a beats-phase
    // deadlock → full re-roll of all seven structural passes. Validation is
    // code-only — no LLM cost. build-intro runs ONCE after the validation
    // loop succeeds.
    const worstCasePath =
      (1 + MAX_VALIDATE_RETRIES) * (beats + cast + map + items + interactables + dares + self) + intro;

    expect(estimate).toBeGreaterThanOrEqual(worstCasePath);
  });

  it('estimate is finite and positive', async () => {
    const estimate = await estimateAdventureBuildCredits();
    expect(estimate).toBeGreaterThan(0);
    expect(Number.isFinite(estimate)).toBe(true);
  });

  it('build-intro cost stays within a sane sanity budget', async () => {
    // Intro is a small narrative pass: ~200 words structured output + Flash-Lite
    // reasoning headroom. 4096 maxTokens caps the worst-case cost. This is
    // a drift guard — if someone bumps the intro maxTokens past 16384 without
    // a property-test update, this assertion will surface it.
    const intro = await worstCaseFor(USE_CASES.intro);
    expect(intro).toBeLessThan(10000);
  });
});

// ============================================================================
// Mini-Games token-overhead drift guard
// ============================================================================
//
// build-interactables and build-beats prompts were extended in Phase 2 to
// teach the LLM the mini-game discriminated union + Class-C content rules
// (per-DARE kind decision, Insult-Duel exchanges, Voodoo-Recipe item picks,
// Deduction distractor texts). Worst-case extra output:
//   - 4 mini-game DAREs × ~100 tokens decision overhead = ~400
//   - 1 Insult-Duel × 7 exchanges × 4 strings × 30 chars ≈ ~1200 tokens
//   - 1 Voodoo-Recipe = ~150 tokens
//   - 1 Deduction (2 distractors) = ~150 tokens
//   ────────────────────────────────────
//   Total worst-case overhead: ~2000 tokens output
//
// We keep maxTokens unchanged at the pre-mini-game values (~32k for
// interactables, ~32k for beats) — the headroom must cover this. These
// tests fail the moment someone shrinks the budget below what the new
// guidance demands.
//
// References:
//   - prompt extension: src/lib/ai/prompts/{de,en}/adventure/minigames-guidance.ts
//   - exec config: src/shared/config/usecase.config.ts EXEC_CONFIG entries
// ============================================================================

import { getMaxTokensForUseCase } from '@/shared/config/usecase.config';

describe('mini-games token-overhead — drift guard', () => {
  const MINIGAME_OVERHEAD_TOKENS = 2000;

  it('build-dares maxTokens leaves room for ~2000 tokens of mini-game content', () => {
    // 2026-05-17 split: mini-game / Class-C content moved from
    // build-interactables to build-dares. The drift guard moved with it.
    // 8192 covers 3-5 DAREs with full Class-C content (deduction distractors,
    // insult-duel exchanges, sequence-puzzle steps).
    const maxTokens = getMaxTokensForUseCase(USE_CASES.dares);
    expect(maxTokens).toBeGreaterThanOrEqual(MINIGAME_OVERHEAD_TOKENS);
  });

  it('build-interactables maxTokens covers 25-35 hotspots (Pass-A only, no dares)', () => {
    // Pass-A budget was reduced from 32768 to 24576 in the 2026-05-17 split.
    // Still covers 25-35 hotspots × locale-record (look + defaultGateMessage
    // + useCombinations entries). Drift guard: must stay ≥ 20000.
    const maxTokens = getMaxTokensForUseCase(USE_CASES.interactables);
    expect(maxTokens).toBeGreaterThanOrEqual(20000);
  });

  it('build-beats maxTokens leaves room for combat-mini-game JSON', () => {
    const maxTokens = getMaxTokensForUseCase(USE_CASES.beats);
    // build-beats overhead is smaller (one combatMinigame field per
    // COMBAT-beat, typically 0-1 COMBAT beats per adventure). Allow 500
    // tokens of overhead headroom.
    expect(maxTokens).toBeGreaterThanOrEqual(32768 - 500);
  });

  it('estimate ≥ worst-case-path even if mini-games push outputs to maxTokens', async () => {
    // The existing happy-path test already proves this via the maxTokens-
    // based worstCaseFor; mini-games can only PUSH output up to maxTokens
    // since costs are bounded by maxTokens. So a tighter property follows
    // from the existing one — kept here as an explicit anchor.
    const estimate = await estimateAdventureBuildCredits();
    const interactablesWorst = await worstCaseFor(USE_CASES.interactables);
    const beatsWorst = await worstCaseFor(USE_CASES.beats);
    expect(estimate).toBeGreaterThanOrEqual(interactablesWorst + beatsWorst);
  });
});
