/**
 * The image model has two names: the cfg_models row name (Google's model ID,
 * e.g. 'gemini-3.1-flash-image') and the tti-middleware's internal ID
 * (capabilities.middlewareModelId, e.g. 'gemini-flash-image-2'). Billing and job
 * metadata must record the cfg_models name — bill_usage_view joins cfg_models by
 * it. The pricing lookup therefore has to hand both names to the routes.
 */
import { describe, it, expect } from 'vitest';
import { getTTIModelPricing, getDefaultTTIPricing } from '@/lib/tti/ttiModelPricing';

const STANDARD_ROW = {
  model_name: 'gemini-3.1-flash-image',
  capabilities: { middlewareModelId: 'gemini-flash-image-2', pricing: { perImage: 0.074 } },
};

/** cfg_models mock: answers a lookup by model_name or by tier 'standard' with STANDARD_ROW. */
function mockSupabase() {
  return {
    from: () => {
      const filters: Record<string, unknown> = {};
      const chain = {
        select: () => chain,
        eq: (column: string, value: unknown) => {
          filters[column] = value;
          return chain;
        },
        single: async () =>
          filters.tier === 'standard' || filters.model_name === STANDARD_ROW.model_name
            ? { data: STANDARD_ROW, error: null }
            : { data: null, error: new Error('not found') },
      };
      return chain;
    },
  } as unknown as Parameters<typeof getTTIModelPricing>[0];
}

describe('TTI pricing carries both model names', () => {
  it('getTTIModelPricing returns the cfg_models name and the middleware ID', async () => {
    const pricing = await getTTIModelPricing(mockSupabase(), 'gemini-3.1-flash-image');
    expect(pricing.dbModelName).toBe('gemini-3.1-flash-image');
    expect(pricing.middlewareModelId).toBe('gemini-flash-image-2');
  });

  it('getDefaultTTIPricing returns the standard row name, not the middleware ID', async () => {
    const pricing = await getDefaultTTIPricing(mockSupabase());
    expect(pricing.dbModelName).toBe('gemini-3.1-flash-image');
    expect(pricing.middlewareModelId).toBe('gemini-flash-image-2');
  });
});
