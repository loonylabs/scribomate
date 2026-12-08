/**
 * ScribomateBaseAIUseCase — Plumbing Tests (R19)
 *
 * Verifies that UseCase-configured defaults (reasoningEffort, temperature)
 * are correctly injected into finalRequest BEFORE super.execute() is called.
 *
 * Regression coverage for R19: Previously _requestedReasoningEffort was set
 * but never written back into finalRequest → library's base-ai.usecase.js:160
 * (const effectiveReasoningEffort = request.reasoningEffort) saw undefined.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BaseAIUseCase as LibraryBaseAIUseCase } from '@loonylabs/llm-middleware';
import {
  ScribomateBaseAIUseCase,
  BaseAIRequest,
  BaseAIResult,
} from '@/usecases/ai-usecases/base/scribomate-base-ai.usecase';
import type { UseCase } from '@/shared/config/model-availability.config';

// -----------------------------------------------------------------
// Mocks
// -----------------------------------------------------------------

vi.mock('@/lib/logging', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/llm/initLLMRegionRotation', () => ({
  ensureLLMRegionRotationInitialized: vi.fn(() => Promise.resolve()),
}));

// Model cache mock — returns capability flag
const mockGetModelCost = vi.fn();
vi.mock('@/lib/quota/model-config-cache', () => ({
  getModelConfigCached: vi.fn(() =>
    Promise.resolve({ getModelCost: mockGetModelCost })
  ),
  getCostCalculatorCached: vi.fn(() =>
    Promise.resolve({
      calculateLLMCost: vi.fn(() => ({ totalCostDollars: 0 })),
    })
  ),
}));

vi.mock('@/shared/config/models.config', () => ({
  getModelConfig: vi.fn(() => ({
    name: 'test-model',
    baseUrl: 'https://api.test.com',
    temperature: 0.7,
  })),
}));

// Config defaults per UseCase
vi.mock('@/shared/config/model-availability.config', async () => {
  const actual = await vi.importActual<typeof import('@/shared/config/model-availability.config')>(
    '@/shared/config/model-availability.config'
  );
  return {
    ...actual,
    getDefaultReasoningEffortForUseCase: vi.fn(() => 'low'),
    getDefaultTemperatureForUseCase: vi.fn(() => 'balanced'),
  };
});

vi.mock('@/shared/utils/request-parser/BookContextRequestParser', () => ({
  BookContextRequestParser: { parseRequest: vi.fn(() => 'parsed') },
}));

// -----------------------------------------------------------------
// Test subclass
// -----------------------------------------------------------------

interface TestRequest extends BaseAIRequest<string> {
  prompt?: string;
}

class TestUseCase extends ScribomateBaseAIUseCase<string, TestRequest, BaseAIResult> {
  get publicModelConfig() { return this.modelConfig; }
  readonly useCase: UseCase = 'generate-book-seo-metadata';
  protected readonly systemMessage = 'test system';

  protected getSystemMessage(): string {
    return 'test system';
  }
  protected getUserTemplate() {
    return (p: string) => p;
  }
  protected createResult(): BaseAIResult {
    return { model: 'test-model', content: '{}', generatedContent: '{}', usedPrompt: '' } as unknown as BaseAIResult;
  }
}

// -----------------------------------------------------------------
// Tests
// -----------------------------------------------------------------

describe('ScribomateBaseAIUseCase — reasoning/temperature plumbing (R19)', () => {
  let superExecuteSpy: ReturnType<typeof vi.spyOn>;
  let capturedRequest: TestRequest | undefined;

  beforeEach(() => {
    capturedRequest = undefined;
    superExecuteSpy = vi
      .spyOn(LibraryBaseAIUseCase.prototype, 'execute')
      .mockImplementation(async function (this: unknown, req: TestRequest) {
        capturedRequest = req;
        return {
          model: 'test-model',
          content: '{}',
          generatedContent: '{}',
          usedPrompt: '',
          usage: { inputTokens: 10, outputTokens: 10 },
        } as unknown as BaseAIResult;
      });

    // Default: model supports reasoning (post 20260509 refactor: reasoning
    // moved from properties → capabilities as a technical capability).
    mockGetModelCost.mockResolvedValue({
      provider: 'vertex',
      capabilities: { reasoning: true },
      display: {},
    });
  });

  it('injects UseCase default reasoningEffort when request omits it AND model supports reasoning', async () => {
    const uc = new TestUseCase();
    await uc.execute({ model: 'gemini-3.1-pro-preview' } as TestRequest);

    expect(capturedRequest?.reasoningEffort).toBe('low');
  });

  it('respects explicit reasoningEffort from request (does not overwrite with default)', async () => {
    const uc = new TestUseCase();
    await uc.execute({
      model: 'gemini-3.1-pro-preview',
      reasoningEffort: 'medium',
    } as TestRequest);

    expect(capturedRequest?.reasoningEffort).toBe('medium');
  });

  it('respects explicit "none" from request (user wants to disable thinking)', async () => {
    const uc = new TestUseCase();
    await uc.execute({
      model: 'gemini-3.1-pro-preview',
      reasoningEffort: 'none',
    } as TestRequest);

    expect(capturedRequest?.reasoningEffort).toBe('none');
  });

  it('skips reasoningEffort injection when model does not support reasoning', async () => {
    mockGetModelCost.mockResolvedValue({
      provider: 'vertex',
      capabilities: { reasoning: false },
      display: {},
    });

    const uc = new TestUseCase();
    await uc.execute({ model: 'gemini-3-flash-preview' } as TestRequest);

    expect(capturedRequest?.reasoningEffort).toBeUndefined();
  });

  it('injects UseCase default temperature into finalRequest when request omits it (R31)', async () => {
    const uc = new TestUseCase();
    await uc.execute({ model: 'gemini-3.1-pro-preview' } as TestRequest);
    // Post-R31: Temperature flows through request.temperature (llm-middleware >=2.27.1).
    expect(capturedRequest?.temperature).toBeTypeOf('number');
    expect(capturedRequest?.temperature).toBeGreaterThan(0);
  });

  it('respects explicit temperature from request (does not overwrite with default)', async () => {
    const uc = new TestUseCase();
    await uc.execute({
      model: 'gemini-3.1-pro-preview',
      temperature: 1.5,
    } as TestRequest);
    expect(capturedRequest?.temperature).toBe(1.5);
  });

  it('modelConfig.temperature stays at static default 0.7 regardless of request (R31)', async () => {
    const uc = new TestUseCase();
    await uc.execute({
      model: 'gemini-3.1-pro-preview',
      temperature: 1.5,
    } as TestRequest);
    expect(uc.publicModelConfig.temperature).toBe(0.7);
  });
});
