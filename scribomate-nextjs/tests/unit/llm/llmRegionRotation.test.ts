/**
 * LLM Region Rotation Config Unit Tests
 *
 * Tests for DB-driven region rotation config lookup.
 * Mirrors the TTI test pattern from ttiRegionRotation.test.ts.
 *
 * Verifies:
 * - getLLMRegionRotation() reads from cfg_models capabilities
 * - Correct query filters (model_type='llm', provider='vertex')
 * - Fallback when no DB config available
 * - Validation of malformed configs
 */

import { describe, test, expect, vi } from 'vitest';
import { getLLMRegionRotation } from '@/lib/llm/llmRegionRotation';
import type { RegionRotationConfigDB } from '@/shared/types/model-config.types';

// Mock Supabase client factory
function createMockSupabase(responseData: unknown, responseError: unknown = null) {
  return {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              not: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  single: vi.fn().mockResolvedValue({
                    data: responseData,
                    error: responseError,
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    }),
  } as never;
}

describe('getLLMRegionRotation', () => {
  const VALID_ROTATION: RegionRotationConfigDB = {
    regions: [
      'europe-west4',
      'europe-west1',
      'europe-north1',
      'europe-central2',
      'europe-west8',
      'europe-southwest1',
      'us-central1',
    ],
    fallback: 'global',
    alwaysTryFallback: true,
  };

  test('should return region rotation from DB capabilities', async () => {
    const supabase = createMockSupabase({
      capabilities: {
        regionRotation: VALID_ROTATION,
        temperature: { default: 0.7, min: 0, max: 2.0 },
        pricing: { inputPerMillion: 0.15, outputPerMillion: 0.6 },
      },
    });

    const result = await getLLMRegionRotation(supabase);

    expect(result).toEqual(VALID_ROTATION);
    expect(result!.regions).toHaveLength(7);
    expect(result!.regions[0]).toBe('europe-west4');
    expect(result!.fallback).toBe('global');
    expect(result!.alwaysTryFallback).toBe(true);
  });

  test('should return null when no Vertex LLM model has regionRotation', async () => {
    const supabase = createMockSupabase(null, { message: 'no rows' });

    const result = await getLLMRegionRotation(supabase);

    expect(result).toBeNull();
  });

  test('should return null when DB query fails', async () => {
    const supabase = createMockSupabase(null, { message: 'connection error' });

    const result = await getLLMRegionRotation(supabase);

    expect(result).toBeNull();
  });

  test('should return null when capabilities has no regionRotation', async () => {
    const supabase = createMockSupabase({
      capabilities: {
        temperature: { default: 0.7, min: 0, max: 2.0 },
        pricing: { inputPerMillion: 0.15, outputPerMillion: 0.6 },
      },
    });

    const result = await getLLMRegionRotation(supabase);

    expect(result).toBeNull();
  });

  // Post-fix (2026-05-09 region-rotation regression): a rotation config is
  // usable if it has EITHER regions OR fallback. The earlier "AND" guard
  // dropped configs like `{regions: [], fallback: 'global'}` (used by
  // global-only models such as gemini-3.1-flash-lite) and silently reverted
  // to the default us-central1 endpoint. The middleware itself now requires
  // a non-empty regions list, but that's enforced upstream of this lookup
  // (the migration sets regions=['global'] for those models).

  test('should return rotation when regions empty but fallback set (fallback-only)', async () => {
    const supabase = createMockSupabase({
      capabilities: {
        regionRotation: { regions: [], fallback: 'global' },
      },
    });

    const result = await getLLMRegionRotation(supabase);

    expect(result).toEqual({ regions: [], fallback: 'global' });
  });

  test('should return rotation when regions present but no fallback', async () => {
    const supabase = createMockSupabase({
      capabilities: {
        regionRotation: { regions: ['europe-west4'] },
      },
    });

    const result = await getLLMRegionRotation(supabase);

    expect(result).toEqual({ regions: ['europe-west4'] });
  });

  test('should return null when both regions empty AND fallback missing', async () => {
    const supabase = createMockSupabase({
      capabilities: {
        regionRotation: { regions: [] },
      },
    });

    const result = await getLLMRegionRotation(supabase);

    expect(result).toBeNull();
  });

  test('should handle rotation without alwaysTryFallback (optional field)', async () => {
    const rotationWithoutFlag: RegionRotationConfigDB = {
      regions: ['europe-west4', 'us-central1'],
      fallback: 'global',
    };
    const supabase = createMockSupabase({
      capabilities: { regionRotation: rotationWithoutFlag },
    });

    const result = await getLLMRegionRotation(supabase);

    expect(result).toEqual(rotationWithoutFlag);
    expect(result!.alwaysTryFallback).toBeUndefined();
  });

  test('should query cfg_models with correct filters', async () => {
    const fromMock = vi.fn();
    const selectMock = vi.fn();
    const eq1Mock = vi.fn(); // model_type
    const eq2Mock = vi.fn(); // provider
    const eq3Mock = vi.fn(); // active
    const notMock = vi.fn();
    const limitMock = vi.fn();
    const singleMock = vi.fn().mockResolvedValue({ data: null, error: { message: 'no rows' } });

    limitMock.mockReturnValue({ single: singleMock });
    notMock.mockReturnValue({ limit: limitMock });
    eq3Mock.mockReturnValue({ not: notMock });
    eq2Mock.mockReturnValue({ eq: eq3Mock });
    eq1Mock.mockReturnValue({ eq: eq2Mock });
    selectMock.mockReturnValue({ eq: eq1Mock });
    fromMock.mockReturnValue({ select: selectMock });

    const supabase = { from: fromMock } as never;
    await getLLMRegionRotation(supabase);

    expect(fromMock).toHaveBeenCalledWith('cfg_models');
    expect(selectMock).toHaveBeenCalledWith('capabilities');
    expect(eq1Mock).toHaveBeenCalledWith('model_type', 'llm');
    expect(eq2Mock).toHaveBeenCalledWith('provider', 'vertex');
    expect(eq3Mock).toHaveBeenCalledWith('active', true);
    expect(notMock).toHaveBeenCalledWith('capabilities->regionRotation', 'is', null);
    expect(limitMock).toHaveBeenCalledWith(1);
  });
});
