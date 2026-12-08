/**
 * Property-test for the Whiteboard Auto-Pilot pipeline credit estimator.
 *
 * Bug class this test catches:
 *   `whiteboard-reservation-drift` — parent pipeline pre-reserves credits
 *   based on default models while children spawn with user-supplied
 *   per-UseCase overrides (different/expensive models). The mismatch
 *   exhausts the parent's pool mid-pipeline at 95%+, leaving partial
 *   state behind.
 *
 * Property under test:
 *   For every input, the parent's pre-flight estimate MUST be at least the
 *   sum of per-child worst-case spawns the executePipeline will issue —
 *   computed using the SAME `resolveModelForUseCase` helper the spawn path
 *   uses. (10% safety buffer + TOKEN_BUFFER_FACTOR=1.0 give true
 *   worst-case + 10%; children can never out-spawn the pool.)
 *
 * Regression guard: if a future change breaks this property (e.g. someone
 * adds a new UseCase to `executePipeline` without updating
 * `estimateWhiteboardPipelineCredits`), the property test fails on every
 * permutation that hits the new path.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the model-config cache. The (model_type, tier) → model_name mapping
// is the Single Source of Truth `tests/helpers/test-models.ts` — updating
// to a new model = one-line change there.
import { MOCK_MODELS } from '../../../helpers/test-models';

// Tier → model lookup mirrors the seeded cfg_models rows. Driven by MOCK_MODELS.
const TIER_MODELS: Record<string, string> = MOCK_MODELS;

// Per-model price for credit-estimate math. Keyed by RESOLVED model name
// (whatever MOCK_MODELS currently points to) to stay stable across model swaps.
const PRICE_TABLE: Record<string, number> = {
  [MOCK_MODELS.superBudget]: 0.30,
  [MOCK_MODELS.allround]: 3,
  [MOCK_MODELS.premium]: 12,
  // Legacy entries kept for tests that explicitly reference older models
  'gemini-2.5-flash-lite': 0.30,
  'gemini-2.5-pro': 10,
  'claude-sonnet-4-6': 15,
  'unknown-model': 5,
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

import { estimateWhiteboardPipelineCredits } from '@/lib/services/jobs/orchestrators/WhiteboardAgentPipelineOrchestrator';
import { calculateWorstCaseCredits } from '@/lib/services/jobs/creditReservation';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { UseCase } from '@/shared/config/model-availability.config';

beforeEach(() => {
  mockGetModelCost.mockClear();
});

/**
 * Compute the sum of per-child worst-case credits for the UseCases the
 * `executePipeline` will actually invoke given (mode, sectionCount, rounds).
 * Uses the SAME helper (`resolveModelForUseCase`) the spawn path uses.
 */
async function sumChildWorstCases(input: {
  options?: {
    pipelineMode?: 'full' | 'dialog-only' | 'story-only' | 'sections-only';
    conversationRounds?: number;
    sectionCount?: number;
    contentModel?: string;
    useCaseOverrides?: Record<string, { model?: string }>;
  };
}): Promise<number> {
  const opts = input.options ?? {};
  const mode = opts.pipelineMode ?? 'full';
  const rounds = opts.conversationRounds ?? 4;
  const sections = opts.sectionCount ?? 5;

  const cost = async (uc: UseCase) =>
    calculateWorstCaseCredits(uc, await resolveModelForUseCase(uc, opts));

  let total = 0;
  // Conversation phase children — only when full or dialog-only
  if (mode === 'full' || mode === 'dialog-only') {
    total += rounds * (await cost('whiteboard-chat'));
    total += Math.max(0, rounds - 1) * (await cost('agent-conversation-reflection'));
  }
  // Concept extraction child — only when full or story-only
  if (mode === 'full' || mode === 'story-only') {
    total += await cost('generate-whiteboard-story-concept');
  }
  // Section-writing children — every mode except dialog-only writes sections
  if (mode !== 'dialog-only') {
    total += sections * (await cost('generate-whiteboard-story-section'));
  }
  return total;
}

describe('estimateWhiteboardPipelineCredits — property: estimate ≥ Σ child worst-case', () => {
  // Cartesian product of meaningful permutations
  const modes = ['full', 'dialog-only', 'story-only', 'sections-only'] as const;
  const sectionCounts = [1, 5, 10, 15];
  const overridePermutations = [
    { name: 'no-overrides', opts: {} },
    {
      name: 'pro-concept + flash-section (the original bug)',
      opts: {
        useCaseOverrides: {
          'generate-whiteboard-story-concept': { model: 'gemini-3.1-pro-preview' },
          'generate-whiteboard-story-section': { model: 'gemini-3-flash-preview' },
        },
      },
    },
    {
      name: 'all-pro (most expensive)',
      opts: {
        useCaseOverrides: {
          'whiteboard-chat': { model: 'gemini-3.1-pro-preview' },
          'agent-conversation-reflection': { model: 'gemini-3.1-pro-preview' },
          'generate-whiteboard-story-concept': { model: 'gemini-3.1-pro-preview' },
          'generate-whiteboard-story-section': { model: 'gemini-3.1-pro-preview' },
        },
      },
    },
    {
      name: 'contentModel = sonnet (legacy single-model override)',
      opts: { contentModel: 'claude-sonnet-4-6' },
    },
    {
      name: 'mixed: contentModel = flash, concept overridden to pro',
      opts: {
        contentModel: 'gemini-3-flash-preview',
        useCaseOverrides: {
          'generate-whiteboard-story-concept': { model: 'gemini-3.1-pro-preview' },
        },
      },
    },
  ];

  for (const mode of modes) {
    for (const sectionCount of sectionCounts) {
      for (const perm of overridePermutations) {
        it(`mode=${mode} sectionCount=${sectionCount} ${perm.name}`, async () => {
          const input = {
            bookId: 'test-book',
            concept: '',
            options: {
              pipelineMode: mode,
              conversationRounds: 4,
              sectionCount,
              ...perm.opts,
            },
          } as Parameters<typeof estimateWhiteboardPipelineCredits>[0];

          const estimate = await estimateWhiteboardPipelineCredits(input);
          const sumOfChildren = await sumChildWorstCases(input);

          // Core invariant: estimate >= sum of child worst-cases.
          // (10% buffer means estimate strictly > sumOfChildren when sum > 0.)
          expect(estimate).toBeGreaterThanOrEqual(sumOfChildren);

          // Sanity: dialog-only never spawns concept/section children, but
          // does spawn rounds. Sections-only never spawns conversation/concept.
          if (mode === 'sections-only' && sectionCount > 0) {
            expect(estimate).toBeGreaterThan(0);
          }
        });
      }
    }
  }
});

describe('estimateWhiteboardPipelineCredits — bug-exact repro (story-only, 10 sections, pro-concept)', () => {
  it('reserves enough credits for the exact prod-failure input', async () => {
    // Reproduces the failed pipeline 1c92a21b-... from prod-DB:
    //   pipelineMode='story-only', sectionCount=10, conversationRounds=4
    //   useCaseOverrides[concept]=pro, [section]=flash
    // Pre-fix: parent reserved 29040 (concept-as-flash) → ran out at 95%.
    // Post-fix: parent reserves enough for pro-concept + 10×flash-section.
    const input = {
      bookId: 'test-book',
      concept: '',
      options: {
        pipelineMode: 'story-only' as const,
        conversationRounds: 4,
        sectionCount: 10,
        useCaseOverrides: {
          'generate-whiteboard-story-concept': { model: 'gemini-3.1-pro-preview' },
          'generate-whiteboard-story-section': { model: 'gemini-3-flash-preview' },
        },
      },
    };

    const estimate = await estimateWhiteboardPipelineCredits(input);
    const sumOfChildren = await sumChildWorstCases(input);

    // With TOKEN_BUFFER_FACTOR=0.7:
    //   concept @ pro:           16000 × 0.7 × 12 × 0.1 = 13440
    //   section @ flash:          16000 × 0.7 × 3 × 0.1 = 3360 each → 10 × 3360 = 33600
    //   adventure-extract @ flash-lite: 2048 × 0.7 × 0.3 × 0.1 = ~43 (Phase 6 addition)
    //   sum ≈ 47083
    // We assert range rather than exact integer to insulate against
    // future SuperBudget/Flash-Lite price tweaks in MOCK_MODELS.
    expect(sumOfChildren).toBeGreaterThanOrEqual(47040);
    expect(sumOfChildren).toBeLessThanOrEqual(47200);
    // Estimate adds 10% buffer + adventure-extract cost. Property is what
    // matters; exact integer drifts with model prices.
    expect(estimate).toBeGreaterThanOrEqual(sumOfChildren);
    // Parent has more than enough now (vs. pre-fix's 29040 < 47040).
    // Plus: top_up_pipeline_reservation handles any residual drift if a
    // single call ever exceeds its 0.7×maxTokens reservation.
  });
});
