/**
 * Property-test for the Adventure Prep pipeline credit estimator.
 *
 * Bug class this test catches:
 *   `adventure-prep-reservation-drift` — the prep pipeline spawns N
 *   extract-section-context children (one per section) + 1 extract-hooks
 *   child. The pre-flight estimate MUST cover the worst-case sum:
 *   N × extractCtxWorst + 1 × extractHooksWorst.
 *
 * Property under test:
 *   estimate ≥ N × worst-case(extract-section-context) + worst-case(extract-hooks)
 *   for any sectionCount N ≥ 0.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MOCK_MODELS } from '../../../helpers/test-models';

const TIER_MODELS: Record<string, string> = MOCK_MODELS;
const PRICE_TABLE: Record<string, number> = {
  [MOCK_MODELS.superBudget]: 0.3,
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

// Mock the service client used in estimateAdventurePrepCredits to fetch
// section count. We control the count per test.
let mockSectionCount = 5;

vi.mock('@/lib/services/jobs/serviceClient', () => ({
  createJobServiceClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => Promise.resolve({ count: mockSectionCount, data: null, error: null }),
      }),
    }),
  }),
}));

import { estimateAdventurePrepCredits } from '@/lib/services/jobs/orchestrators/AdventurePrepPipelineOrchestrator';
import { calculateWorstCaseCredits } from '@/lib/services/jobs/creditReservation';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import type { UseCase } from '@/shared/config/model-availability.config';

const TEST_BOOK_ID = '00000000-0000-0000-0000-000000000001';

async function worstCaseFor(uc: UseCase): Promise<number> {
  return calculateWorstCaseCredits(uc, await resolveModelForUseCase(uc, undefined));
}

beforeEach(() => {
  mockGetModelCost.mockClear();
});

describe('estimateAdventurePrepCredits — property: estimate covers N × compress + extract', () => {
  it('estimate ≥ 5 × compress + extract  (typical 5-section book)', async () => {
    mockSectionCount = 5;
    const estimate = await estimateAdventurePrepCredits({ bookId: TEST_BOOK_ID });

    const compress = await worstCaseFor('adventure-extract-section-context');
    const extract = await worstCaseFor('adventure-extract-hooks');

    expect(estimate).toBeGreaterThanOrEqual(5 * compress + extract);
  });

  it('estimate ≥ 10 × compress + extract  (long book)', async () => {
    mockSectionCount = 10;
    const estimate = await estimateAdventurePrepCredits({ bookId: TEST_BOOK_ID });

    const compress = await worstCaseFor('adventure-extract-section-context');
    const extract = await worstCaseFor('adventure-extract-hooks');

    expect(estimate).toBeGreaterThanOrEqual(10 * compress + extract);
  });

  it('estimate ≥ extract  (zero-section edge case)', async () => {
    mockSectionCount = 0;
    const estimate = await estimateAdventurePrepCredits({ bookId: TEST_BOOK_ID });

    const extract = await worstCaseFor('adventure-extract-hooks');
    expect(estimate).toBeGreaterThanOrEqual(extract);
  });

  it('estimate is finite and positive', async () => {
    mockSectionCount = 5;
    const estimate = await estimateAdventurePrepCredits({ bookId: TEST_BOOK_ID });
    expect(estimate).toBeGreaterThan(0);
    expect(Number.isFinite(estimate)).toBe(true);
  });
});
