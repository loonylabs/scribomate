/**
 * TTI Region Rotation Config Unit Tests
 *
 * Tests for DB-driven region rotation config lookup (R7 refactoring).
 * Verifies:
 * - getTTIRegionRotation() reads from cfg_models capabilities
 * - Fallback when no DB config available
 * - Validation of malformed configs
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { getTTIRegionRotation } from '@/lib/tti/ttiModelPricing';
import {
  resetTTIServiceForTesting,
  _testRegionRotation,
} from '@/lib/tti/ttiService';
import type { RegionRotationConfigDB } from '@/shared/types/model-config.types';
import type { GoogleCloudRegion } from '@loonylabs/tti-middleware';

// Mock Supabase client factory
function createMockSupabase(responseData: unknown, responseError: unknown = null) {
  return {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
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
  } as never;
}

describe('getTTIRegionRotation', () => {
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
      capabilities: { regionRotation: VALID_ROTATION, pricing: { perImage: 0.039 } },
    });

    const result = await getTTIRegionRotation(supabase);

    expect(result).toEqual(VALID_ROTATION);
    expect(result!.regions).toHaveLength(7);
    expect(result!.regions[0]).toBe('europe-west4');
    expect(result!.fallback).toBe('global');
    expect(result!.alwaysTryFallback).toBe(true);
  });

  test('should return null when no T2Image model has regionRotation', async () => {
    const supabase = createMockSupabase(null, { message: 'no rows' });

    const result = await getTTIRegionRotation(supabase);

    expect(result).toBeNull();
  });

  test('should return null when DB query fails', async () => {
    const supabase = createMockSupabase(null, { message: 'connection error' });

    const result = await getTTIRegionRotation(supabase);

    expect(result).toBeNull();
  });

  test('should return null when capabilities has no regionRotation', async () => {
    const supabase = createMockSupabase({
      capabilities: { pricing: { perImage: 0.039 } },
    });

    // The Supabase .not('capabilities->regionRotation', 'is', null) filter
    // should prevent this, but we validate defensively
    const result = await getTTIRegionRotation(supabase);

    expect(result).toBeNull();
  });

  test('should return null when regionRotation has empty regions', async () => {
    const supabase = createMockSupabase({
      capabilities: {
        regionRotation: { regions: [], fallback: 'global' },
      },
    });

    const result = await getTTIRegionRotation(supabase);

    expect(result).toBeNull();
  });

  test('should return null when regionRotation has no fallback', async () => {
    const supabase = createMockSupabase({
      capabilities: {
        regionRotation: { regions: ['europe-west4'] },
      },
    });

    const result = await getTTIRegionRotation(supabase);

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

    const result = await getTTIRegionRotation(supabase);

    expect(result).toEqual(rotationWithoutFlag);
    expect(result!.alwaysTryFallback).toBeUndefined();
  });

  test('should query cfg_models with correct filters', async () => {
    const fromMock = vi.fn();
    const selectMock = vi.fn();
    const eq1Mock = vi.fn();
    const eq2Mock = vi.fn();
    const notMock = vi.fn();
    const limitMock = vi.fn();
    const singleMock = vi.fn().mockResolvedValue({ data: null, error: { message: 'no rows' } });

    limitMock.mockReturnValue({ single: singleMock });
    notMock.mockReturnValue({ limit: limitMock });
    eq2Mock.mockReturnValue({ not: notMock });
    eq1Mock.mockReturnValue({ eq: eq2Mock });
    selectMock.mockReturnValue({ eq: eq1Mock });
    fromMock.mockReturnValue({ select: selectMock });

    const supabase = { from: fromMock } as never;
    await getTTIRegionRotation(supabase);

    expect(fromMock).toHaveBeenCalledWith('cfg_models');
    expect(selectMock).toHaveBeenCalledWith('capabilities');
    expect(eq1Mock).toHaveBeenCalledWith('model_type', 't2image');
    expect(eq2Mock).toHaveBeenCalledWith('active', true);
    expect(notMock).toHaveBeenCalledWith('capabilities->regionRotation', 'is', null);
    expect(limitMock).toHaveBeenCalledWith(1);
  });
});

// ============================================================================
// Per-Model Region Rotation Tracking
// ============================================================================

const {
  applyModelRegionOrder,
  rotateRegionToFront,
  getModelRegionOrders,
  getRegionRotationRef,
  seedState,
} = _testRegionRotation;

const REGIONS: GoogleCloudRegion[] = [
  'europe-west1',
  'europe-west4',
  'us-central1',
  'us-east4',
  'asia-northeast1',
];

describe('TTI Per-Model Region Rotation', () => {
  beforeEach(() => {
    resetTTIServiceForTesting();
  });

  describe('applyModelRegionOrder', () => {
    test('first request for a model uses original DB order', () => {
      const config = seedState(REGIONS);

      applyModelRegionOrder('gemini-flash-image');

      expect(config.regions).toEqual(REGIONS);
    });

    test('initializes model entry in map on first call', () => {
      seedState(REGIONS);

      applyModelRegionOrder('gemini-flash-image');

      const orders = getModelRegionOrders();
      expect(orders.has('gemini-flash-image')).toBe(true);
      expect(orders.get('gemini-flash-image')).toEqual(REGIONS);
    });

    test('does nothing when regionRotationRef is null', () => {
      // No seedState — regionRotationRef remains null
      applyModelRegionOrder('gemini-flash-image');

      const orders = getModelRegionOrders();
      expect(orders.size).toBe(0);
    });

    test('writes model-specific order to shared config', () => {
      const config = seedState(REGIONS);

      // Simulate a previous rotation for this model
      getModelRegionOrders().set('gemini-pro-image', [
        'us-central1',
        'us-east4',
        'asia-northeast1',
        'europe-west1',
        'europe-west4',
      ]);

      applyModelRegionOrder('gemini-pro-image');

      expect(config.regions).toEqual([
        'us-central1',
        'us-east4',
        'asia-northeast1',
        'europe-west1',
        'europe-west4',
      ]);
    });
  });

  describe('rotateRegionToFront', () => {
    test('rotates successful region to front preserving order', () => {
      seedState(REGIONS);
      applyModelRegionOrder('gemini-flash-image');

      rotateRegionToFront('gemini-flash-image', 'us-central1');

      const order = getModelRegionOrders().get('gemini-flash-image');
      expect(order).toEqual([
        'us-central1',
        'us-east4',
        'asia-northeast1',
        'europe-west1',
        'europe-west4',
      ]);
    });

    test('no-op when region is already at front', () => {
      seedState(REGIONS);
      applyModelRegionOrder('gemini-flash-image');

      rotateRegionToFront('gemini-flash-image', 'europe-west1');

      const order = getModelRegionOrders().get('gemini-flash-image');
      expect(order).toEqual(REGIONS);
    });

    test('no-op when region is not in the list', () => {
      seedState(REGIONS);
      applyModelRegionOrder('gemini-flash-image');

      rotateRegionToFront('gemini-flash-image', 'australia-southeast1');

      const order = getModelRegionOrders().get('gemini-flash-image');
      expect(order).toEqual(REGIONS);
    });

    test('no-op when model has no entry', () => {
      seedState(REGIONS);

      rotateRegionToFront('unknown-model', 'us-central1');

      const orders = getModelRegionOrders();
      expect(orders.has('unknown-model')).toBe(false);
    });

    test('rotates last element to front correctly', () => {
      seedState(REGIONS);
      applyModelRegionOrder('gemini-flash-image');

      rotateRegionToFront('gemini-flash-image', 'asia-northeast1');

      const order = getModelRegionOrders().get('gemini-flash-image');
      expect(order).toEqual([
        'asia-northeast1',
        'europe-west1',
        'europe-west4',
        'us-central1',
        'us-east4',
      ]);
    });
  });

  describe('per-model independence', () => {
    test('different models maintain independent region orders', () => {
      seedState(REGIONS);

      applyModelRegionOrder('model-a');
      rotateRegionToFront('model-a', 'us-central1');

      applyModelRegionOrder('model-b');
      rotateRegionToFront('model-b', 'asia-northeast1');

      expect(getModelRegionOrders().get('model-a')).toEqual([
        'us-central1',
        'us-east4',
        'asia-northeast1',
        'europe-west1',
        'europe-west4',
      ]);

      expect(getModelRegionOrders().get('model-b')).toEqual([
        'asia-northeast1',
        'europe-west1',
        'europe-west4',
        'us-central1',
        'us-east4',
      ]);
    });

    test('applying model A order does not affect model B stored order', () => {
      const config = seedState(REGIONS);

      applyModelRegionOrder('model-a');
      applyModelRegionOrder('model-b');

      rotateRegionToFront('model-a', 'us-east4');

      // Apply model A — shared config now has model A's rotated order
      applyModelRegionOrder('model-a');
      expect(config.regions[0]).toBe('us-east4');

      // Apply model B — shared config should revert to original order
      applyModelRegionOrder('model-b');
      expect(config.regions).toEqual(REGIONS);
    });
  });

  describe('successive rotations', () => {
    test('multiple rotations chain correctly', () => {
      seedState(REGIONS);
      applyModelRegionOrder('model-x');

      rotateRegionToFront('model-x', 'us-central1');
      expect(getModelRegionOrders().get('model-x')![0]).toBe('us-central1');

      rotateRegionToFront('model-x', 'europe-west4');
      expect(getModelRegionOrders().get('model-x')![0]).toBe('europe-west4');

      expect(getModelRegionOrders().get('model-x')).toEqual([
        'europe-west4',
        'us-central1',
        'us-east4',
        'asia-northeast1',
        'europe-west1',
      ]);
    });
  });

  describe('resetTTIServiceForTesting', () => {
    test('clears all region rotation state', () => {
      seedState(REGIONS);
      applyModelRegionOrder('model-a');
      rotateRegionToFront('model-a', 'us-central1');

      resetTTIServiceForTesting();

      expect(getModelRegionOrders().size).toBe(0);
      expect(getRegionRotationRef()).toBeNull();
    });
  });
});
