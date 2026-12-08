/**
 * R42 / lj02 — Unit tests for calculateWorstCaseCredits
 *
 * Verifies the formula `credits = ceil(maxTokens × 0.7 × outputPerMillion × 0.1)`
 * with mocked model-config + mocked EXEC_CONFIG entries.
 *
 * @modified whiteboard-reservation-drift fix (2026-05-01) — TOKEN_BUFFER_FACTOR
 *   landed at 0.7 (95th-percentile coverage) after a brief 1.0 stop. Defense-
 *   in-depth (`top_up_pipeline_reservation`) handles any residual drift, so
 *   the per-call buffer can stay tight without re-introducing the original
 *   reservation-exhausted bug class. Expected values are 0.7× the 1.0 values.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the model-config cache to return predictable pricing.
// Tier → model lookup is sourced from MOCK_MODELS so model swaps stay
// to a single one-line change in tests/helpers/test-models.ts.
import { MOCK_MODELS } from '../../helpers/test-models';

const mockGetModelCost = vi.fn();
const mockGetDefaultModelForTier = vi.fn(async (modelType: string, tier: string) => {
  if (modelType !== 'llm') return null;
  return MOCK_MODELS[tier as keyof typeof MOCK_MODELS] ?? null;
});

vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(() => ({
    getModelCost: mockGetModelCost,
    getDefaultModelForTier: mockGetDefaultModelForTier,
  })),
}));

import { calculateWorstCaseCredits } from '@/lib/services/jobs/creditReservation';

beforeEach(() => {
  mockGetModelCost.mockReset();
});

describe('calculateWorstCaseCredits', () => {
  it('applies the formula: maxTokens × 0.7 × outputPerMillion × 0.1', async () => {
    // generate-genre has maxTokens 16384 in EXEC_CONFIG
    // outputPerMillion = $0.30 (Gemini 3 Flash typical)
    // Formula: maxTokens × 0.7 × ($price / 1_000_000) × 100_000 credits/$
    //        = maxTokens × outputPerMillion × 0.07
    // Expected: ceil(16384 × 0.7 × 0.30 × 0.1) = ceil(344.064) = 345
    mockGetModelCost.mockResolvedValueOnce({
      costPerMillionInputTokens: 0.075,
      costPerMillionOutputTokens: 0.30,
    });

    const credits = await calculateWorstCaseCredits('generate-genre', 'gemini-3-flash-preview');
    expect(credits).toBe(345);
  });

  it('handles expensive models correctly', async () => {
    // generate-section has maxTokens 16384
    // outputPerMillion = $15 (Claude Sonnet typical)
    // ceil(16384 × 0.7 × 15 × 0.1) = ceil(17203.2) = 17204
    mockGetModelCost.mockResolvedValueOnce({
      costPerMillionInputTokens: 3.0,
      costPerMillionOutputTokens: 15.0,
    });

    const credits = await calculateWorstCaseCredits('generate-section', 'claude-sonnet-4-6');
    expect(credits).toBe(17204);
  });

  it('falls back to a default output price when pricing lookup fails', async () => {
    // Throw to simulate missing model row in cfg_models
    mockGetModelCost.mockRejectedValueOnce(new Error('model not found'));

    // generate-genre maxTokens=16384, fallback=$5/million
    // ceil(16384 × 0.7 × 5 × 0.1) = ceil(5734.4) = 5735
    const credits = await calculateWorstCaseCredits('generate-genre', 'unknown-model');
    expect(credits).toBe(5735);
  });

  it('falls back when output price is zero', async () => {
    mockGetModelCost.mockResolvedValueOnce({
      costPerMillionInputTokens: 0,
      costPerMillionOutputTokens: 0,
    });

    const credits = await calculateWorstCaseCredits('generate-genre', 'free-model');
    // Should use fallback $5/million instead of computing 0
    expect(credits).toBe(5735);
  });

  it('returns at least 1 credit even for tiny token budgets', async () => {
    // extract-thumbnail-context has maxTokens=512
    // outputPerMillion = 0.001 → ceil(512 × 0.7 × 0.001 × 0.1) = ceil(0.0358) = 1
    mockGetModelCost.mockResolvedValueOnce({
      costPerMillionInputTokens: 0.0005,
      costPerMillionOutputTokens: 0.001,
    });

    const credits = await calculateWorstCaseCredits('extract-thumbnail-context', 'cheap-model');
    expect(credits).toBeGreaterThanOrEqual(1);
  });

  it('rounds up rather than truncating', async () => {
    // generate-genre 16384 × 0.7 × 0.301 × 0.1 = 345.21088 → ceil = 346
    mockGetModelCost.mockResolvedValueOnce({
      costPerMillionInputTokens: 0.0,
      costPerMillionOutputTokens: 0.301,
    });

    const credits = await calculateWorstCaseCredits('generate-genre', 'fractional-model');
    expect(credits).toBe(346);
  });

  it('uses the default model when none is provided', async () => {
    mockGetModelCost.mockResolvedValueOnce({
      costPerMillionInputTokens: 0.075,
      costPerMillionOutputTokens: 0.30,
    });

    const credits = await calculateWorstCaseCredits('generate-genre');
    expect(credits).toBeGreaterThan(0);
    // The mock was called with whatever default the useCase resolved to
    expect(mockGetModelCost).toHaveBeenCalled();
  });
});
