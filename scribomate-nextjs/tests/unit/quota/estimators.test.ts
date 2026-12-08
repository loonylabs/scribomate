/**
 * Drift-Guard Tests for Cost Estimators.
 *
 * The credits-architecture refactor (refactor/credits-architecture) made
 * `estimateXxxCredits` the single source of truth — both the route's
 * pre-flight check AND the worker's actual billing call the same function.
 * This file encodes that invariant.
 *
 * If any of these tests start failing because someone changed an estimator
 * formula, that change MUST also be made in the corresponding worker path —
 * the route's 402 gate would otherwise pass while the worker's deduction
 * fails, leaving the user with a half-completed job and a wallet deduction
 * mid-flight.
 */

import { describe, it, expect, vi } from 'vitest';
import { estimateTTSCredits } from '@/lib/quota/estimators/tts';
import { estimateTTICredits } from '@/lib/quota/estimators/tti';
import { estimateTTVCredits } from '@/lib/quota/estimators/ttv';
import { CREDITS_PER_DOLLAR } from '@/lib/quota/constants';

// ---------------------------------------------------------------------------
// TTS
// ---------------------------------------------------------------------------

function makeMockModelConfigService(dollarsPerChar: number) {
  return {
    calculateTTSCost: vi.fn(
      async (_model: string, chars: number) => chars * dollarsPerChar
    ),
  } as unknown as Parameters<typeof estimateTTSCredits>[0]['modelConfigService'];
}

describe('estimateTTSCredits', () => {
  it('is deterministic for identical inputs', async () => {
    const modelConfigService = makeMockModelConfigService(0.000015);
    const args = {
      text: 'Hello world '.repeat(100),
      model: 'gemini-3.1-flash-tts-preview',
      modelConfigService,
    };
    const a = await estimateTTSCredits(args);
    const b = await estimateTTSCredits(args);
    expect(a).toBe(b);
  });

  it('matches formula: ceil(chars × $/char × multiplier × CREDITS_PER_DOLLAR)', async () => {
    // Worker formula (audioExport.service.ts step 5):
    //   baseCostDollars = chars × $/char         (via modelConfigService)
    //   totalCostDollars = baseCostDollars × multiplier
    //   creditsDeducted ≈ ceil(totalCostDollars × CREDITS_PER_DOLLAR)
    // Estimator MUST match — that's the drift invariant.
    const dollarsPerChar = 0.00001;
    const chars = 5000;
    const modelConfigService = makeMockModelConfigService(dollarsPerChar);

    const result = await estimateTTSCredits({
      text: 'x'.repeat(chars),
      model: 'm',
      modelConfigService,
      storageMultiplier: 1.0,
    });

    const expected = Math.ceil(chars * dollarsPerChar * 1.0 * CREDITS_PER_DOLLAR);
    expect(result).toBe(expected);
  });

  it('applies caller-supplied multiplier', async () => {
    const modelConfigService = makeMockModelConfigService(0.00001);
    const cheap = await estimateTTSCredits({
      text: 'x'.repeat(1000),
      model: 'm',
      modelConfigService,
      storageMultiplier: 1.0,
    });
    const doubled = await estimateTTSCredits({
      text: 'x'.repeat(1000),
      model: 'm',
      modelConfigService,
      storageMultiplier: 2.0,
    });
    expect(doubled).toBe(cheap * 2);
  });

  it('returns at least 1 credit for non-empty text (never under-charge)', async () => {
    const modelConfigService = makeMockModelConfigService(1e-10);
    const result = await estimateTTSCredits({
      text: 'x',
      model: 'm',
      modelConfigService,
    });
    expect(result).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// TTI
// ---------------------------------------------------------------------------

describe('estimateTTICredits', () => {
  /**
   * cfg_models mock: a lookup by model_name answers with `perImage` (or "not
   * found" when undefined); the default lookup (tier 'standard') answers with
   * `standardPerImage`, or "not found" when null.
   */
  function makeMockSupabase(
    perImage?: number,
    perReferenceImage?: number,
    standardPerImage: number | null = 0.074,
  ) {
    return {
      from: () => {
        const filters: Record<string, unknown> = {};
        const chain = {
          select: () => chain,
          eq: (column: string, value: unknown) => {
            filters[column] = value;
            return chain;
          },
          single: async () => {
            if (filters.tier === 'standard') {
              return standardPerImage === null
                ? { data: null, error: new Error('not found') }
                : { data: { model_name: 'standard-model', capabilities: { pricing: { perImage: standardPerImage } } }, error: null };
            }
            return perImage !== undefined
              ? {
                  data: {
                    capabilities: {
                      pricing: {
                        perImage,
                        ...(perReferenceImage !== undefined && { perReferenceImage }),
                      },
                    },
                  },
                  error: null,
                }
              : { data: null, error: new Error('not found') };
          },
        };
        return chain;
      },
    } as unknown as Parameters<typeof estimateTTICredits>[0]['supabase'];
  }

  it('prices a request without a model at the standard-tier model from cfg_models', async () => {
    const defaultPrice = await estimateTTICredits({ model: null, supabase: makeMockSupabase(undefined, undefined, 0.074) });
    const standardPrice = await estimateTTICredits({ model: 'm', supabase: makeMockSupabase(0.074) });
    expect(defaultPrice).toBe(standardPrice);
  });

  it('falls back to the standard-tier price when the model lookup throws', async () => {
    const result = await estimateTTICredits({ model: 'unknown-model', supabase: makeMockSupabase(undefined, undefined, 0.074) });
    const standardPrice = await estimateTTICredits({ model: 'm', supabase: makeMockSupabase(0.074) });
    expect(result).toBe(standardPrice);
  });

  it('fails loudly when no standard-tier image model exists', async () => {
    await expect(
      estimateTTICredits({ model: null, supabase: makeMockSupabase(undefined, undefined, null) }),
    ).rejects.toThrow('No active standard-tier t2image model');
  });

  it('multiplies by imageCount', async () => {
    const supabase = makeMockSupabase(0.04);
    const single = await estimateTTICredits({
      model: 'm',
      supabase,
      imageCount: 1,
    });
    const tripled = await estimateTTICredits({
      model: 'm',
      supabase,
      imageCount: 3,
    });
    expect(tripled).toBe(single * 3);
  });

  it('returns at least 1 credit even when imageCount is zero or negative', async () => {
    const supabase = makeMockSupabase(0.04);
    expect(
      await estimateTTICredits({ model: 'm', supabase, imageCount: 0 })
    ).toBeGreaterThanOrEqual(1);
  });

  it('adds the per-reference surcharge for reference-priced models (FLUX.2)', async () => {
    // flux-2-pro: $0.03 output + $0.015 per reference image
    const supabase = makeMockSupabase(0.03, 0.015);
    const noRefs = await estimateTTICredits({ model: 'flux-2-pro', supabase, referenceImageCount: 0 });
    const twoRefs = await estimateTTICredits({ model: 'flux-2-pro', supabase, referenceImageCount: 2 });
    expect(twoRefs).toBeGreaterThan(noRefs);
    // Exact: each ref adds $0.015 → 2 refs add $0.03 → 0.03 × 100_000 = 3_000 credits.
    // The per-image offset is added once regardless of ref count, so it cancels.
    expect(twoRefs - noRefs).toBe(2 * 0.015 * CREDITS_PER_DOLLAR);
  });

  it('ignores referenceImageCount for flat-priced models (no perReferenceImage)', async () => {
    const supabase = makeMockSupabase(0.04); // Gemini-style flat pricing
    const noRefs = await estimateTTICredits({ model: 'm', supabase, referenceImageCount: 0 });
    const fiveRefs = await estimateTTICredits({ model: 'm', supabase, referenceImageCount: 5 });
    expect(fiveRefs).toBe(noRefs);
  });
});

// ---------------------------------------------------------------------------
// TTV
// ---------------------------------------------------------------------------

describe('estimateTTVCredits', () => {
  it('is deterministic for identical inputs', () => {
    const a = estimateTTVCredits({ durationSeconds: 6 });
    const b = estimateTTVCredits({ durationSeconds: 6 });
    expect(a).toBe(b);
  });

  it('scales linearly with duration', () => {
    // VideoDuration union is 4|5|6|7|8 — pick two values from the set.
    const four = estimateTTVCredits({ durationSeconds: 4 });
    const eight = estimateTTVCredits({ durationSeconds: 8 });
    expect(eight).toBe(four * 2);
  });
});
