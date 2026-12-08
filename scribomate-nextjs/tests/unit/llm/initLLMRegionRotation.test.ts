/**
 * LLM Region Rotation Initializer Unit Tests
 *
 * Tests for the lazy singleton that reconfigures the llm-middleware
 * VertexAI provider with region rotation from DB config.
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

// Mock dependencies before imports
vi.mock('@/lib/llm/llmRegionRotation', () => ({
  getLLMRegionRotation: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn().mockReturnValue({}),
}));

// `vi.mock` is hoisted by the compiler to the top of the file, so plain
// top-level `const x = vi.fn()` declarations referenced inside the factory
// are still in the TDZ when the factory runs. Use `vi.hoisted()` so the
// fns are available at hoisting time. Without this, the factory throws
// `Cannot access 'mockRegisterProviderFn' before initialization` and the
// vitest pool worker ends up with a corrupted module cache — every other
// test file in the same worker that imports `@loonylabs/llm-middleware`
// (transitively or directly) inherits that broken state, manifesting as
// auth-mock leaks elsewhere.
const { mockRegisterProviderFn, mockVertexAIProviderFn } = vi.hoisted(() => ({
  mockRegisterProviderFn: vi.fn(),
  mockVertexAIProviderFn: vi.fn(),
}));

vi.mock('@loonylabs/llm-middleware', () => {
  // Use a real class so `new VertexAIProvider(config)` works
  class MockVertexAIProvider {
    _config: unknown;
    _isVertexAIProvider = true;
    constructor(config: unknown) {
      this._config = config;
      mockVertexAIProviderFn(config);
    }
  }
  return {
    llmService: {
      registerProvider: mockRegisterProviderFn,
    },
    VertexAIProvider: MockVertexAIProvider,
    LLMProvider: {
      VERTEX_AI: 'vertex_ai',
    },
  };
});

vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import {
  ensureLLMRegionRotationInitialized,
  resetLLMRegionRotationForTesting,
} from '@/lib/llm/initLLMRegionRotation';
import { getLLMRegionRotation } from '@/lib/llm/llmRegionRotation';
import { LLMProvider } from '@loonylabs/llm-middleware';
import type { RegionRotationConfigDB } from '@/shared/types/model-config.types';

const mockGetLLMRegionRotation = vi.mocked(getLLMRegionRotation);

describe('ensureLLMRegionRotationInitialized', () => {
  const VALID_ROTATION: RegionRotationConfigDB = {
    regions: ['europe-west4', 'europe-west1', 'us-central1'],
    fallback: 'global',
    alwaysTryFallback: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetLLMRegionRotationForTesting();
    // Ensure env vars are set for tests
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  });

  test('should register VertexAI provider with region rotation when config exists', async () => {
    mockGetLLMRegionRotation.mockResolvedValue(VALID_ROTATION);

    await ensureLLMRegionRotationInitialized();

    expect(mockGetLLMRegionRotation).toHaveBeenCalledTimes(1);
    expect(mockVertexAIProviderFn).toHaveBeenCalledWith({
      regionRotation: {
        regions: VALID_ROTATION.regions,
        fallback: VALID_ROTATION.fallback,
        alwaysTryFallback: true,
      },
    });
    expect(mockRegisterProviderFn).toHaveBeenCalledWith(
      LLMProvider.VERTEX_AI,
      expect.objectContaining({ _isVertexAIProvider: true }),
    );
  });

  test('should NOT register provider when no config in DB', async () => {
    mockGetLLMRegionRotation.mockResolvedValue(null);

    await ensureLLMRegionRotationInitialized();

    expect(mockGetLLMRegionRotation).toHaveBeenCalledTimes(1);
    expect(mockRegisterProviderFn).not.toHaveBeenCalled();
  });

  test('should only initialize once (singleton)', async () => {
    mockGetLLMRegionRotation.mockResolvedValue(VALID_ROTATION);

    await ensureLLMRegionRotationInitialized();
    await ensureLLMRegionRotationInitialized();
    await ensureLLMRegionRotationInitialized();

    expect(mockGetLLMRegionRotation).toHaveBeenCalledTimes(1);
    expect(mockRegisterProviderFn).toHaveBeenCalledTimes(1);
  });

  test('should skip init when Supabase env vars are missing', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    await ensureLLMRegionRotationInitialized();

    expect(mockGetLLMRegionRotation).not.toHaveBeenCalled();
    expect(mockRegisterProviderFn).not.toHaveBeenCalled();
  });

  test('should default alwaysTryFallback to true when not set in DB', async () => {
    const rotationWithoutFlag: RegionRotationConfigDB = {
      regions: ['europe-west4'],
      fallback: 'global',
    };
    mockGetLLMRegionRotation.mockResolvedValue(rotationWithoutFlag);

    await ensureLLMRegionRotationInitialized();

    expect(mockVertexAIProviderFn).toHaveBeenCalledWith({
      regionRotation: {
        regions: ['europe-west4'],
        fallback: 'global',
        alwaysTryFallback: true,
      },
    });
  });

  test('should reset properly for testing', async () => {
    mockGetLLMRegionRotation.mockResolvedValue(VALID_ROTATION);

    await ensureLLMRegionRotationInitialized();
    expect(mockGetLLMRegionRotation).toHaveBeenCalledTimes(1);

    resetLLMRegionRotationForTesting();
    await ensureLLMRegionRotationInitialized();
    expect(mockGetLLMRegionRotation).toHaveBeenCalledTimes(2);
  });
});
