/**
 * Unit tests for `resolveModelForUseCase` — the Single Source of Truth helper
 * that both estimate-time and execute-time paths use to map a UseCase to its
 * configured model. Regressions here cause the
 * `whiteboard-reservation-drift` bug class.
 *
 * Async since the 20260509 tier+display refactor (model name lookup goes
 * through cfg_models.tier via ModelConfigService).
 */

import { describe, it, expect, vi } from 'vitest';
import { MOCK_MODELS } from '../../helpers/test-models';

const mockGetDefaultModelForTier = vi.fn(async (modelType: string, tier: string) => {
  if (modelType !== 'llm') return null;
  return MOCK_MODELS[tier as keyof typeof MOCK_MODELS] ?? null;
});

vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(() => ({
    getDefaultModelForTier: mockGetDefaultModelForTier,
  })),
}));

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';

describe('resolveModelForUseCase', () => {
  it('priority 1: useCaseOverrides[uc].model wins over everything', async () => {
    const model = await resolveModelForUseCase('generate-whiteboard-story-concept', {
      useCaseOverrides: {
        'generate-whiteboard-story-concept': { model: MOCK_MODELS.premium },
      },
      contentModel: MOCK_MODELS.allround,
    });
    expect(model).toBe(MOCK_MODELS.premium);
  });

  it('priority 2: contentModel wins when useCaseOverrides absent', async () => {
    const model = await resolveModelForUseCase('generate-whiteboard-story-section', {
      contentModel: MOCK_MODELS.premium,
    });
    expect(model).toBe(MOCK_MODELS.premium);
  });

  it('priority 2: contentModel wins when useCaseOverrides has no entry for this UseCase', async () => {
    const model = await resolveModelForUseCase('generate-whiteboard-story-section', {
      useCaseOverrides: {
        'generate-whiteboard-story-concept': { model: MOCK_MODELS.premium },
      },
      contentModel: MOCK_MODELS.allround,
    });
    expect(model).toBe(MOCK_MODELS.allround);
  });

  it('priority 2: contentModel wins when useCaseOverrides[uc] has no model field', async () => {
    const model = await resolveModelForUseCase('generate-whiteboard-story-section', {
      useCaseOverrides: {
        'generate-whiteboard-story-section': {},
      },
      contentModel: MOCK_MODELS.allround,
    });
    expect(model).toBe(MOCK_MODELS.allround);
  });

  it('priority 3: falls back to central default tier when nothing else is set', async () => {
    const model = await resolveModelForUseCase('generate-whiteboard-story-section', {});
    // Central default for whiteboard-story-section = superBudget tier → MOCK_MODELS.superBudget
    expect(model).toBe(MOCK_MODELS.superBudget);
  });

  it('priority 3: falls back to central default when ctx is undefined', async () => {
    const model = await resolveModelForUseCase('generate-whiteboard-story-section', undefined);
    expect(model).toBe(MOCK_MODELS.superBudget);
  });

  it('empty-string model in override does NOT short-circuit (falsy guard)', async () => {
    const model = await resolveModelForUseCase('generate-whiteboard-story-section', {
      useCaseOverrides: {
        'generate-whiteboard-story-section': { model: '' },
      },
      contentModel: MOCK_MODELS.premium,
    });
    expect(model).toBe(MOCK_MODELS.premium);
  });

  it('empty-string contentModel does NOT short-circuit (falsy guard)', async () => {
    const model = await resolveModelForUseCase('generate-whiteboard-story-section', {
      contentModel: '',
    });
    expect(model).toBe(MOCK_MODELS.superBudget);
  });
});
