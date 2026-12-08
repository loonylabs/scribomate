/**
 * ModelConfigService — two-tier remap (allround → superBudget).
 *
 * Users get two LLM tiers. The 'allround' tier (which resolves to Kimi K2.5 on
 * AWS Bedrock since the 2026-05-29 EU model mix) is served from 'superBudget'
 * (Vertex flash-lite) instead — on ALL resolution paths. This guards that no
 * request reaches the Bedrock model via the central tier→model chokepoint.
 * Reopening a middle tier means changing this test together with the remap
 * block in getDefaultModelForTier (see the checklist there).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ModelConfigService } from '@/services/quota/model-config.service';

vi.mock('@/lib/logging', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
}));

// Minimal stubs — getDefaultModelForTier only reads modelType/tier/active/modelName.
const MODELS = new Map<string, unknown>([
  ['moonshotai.kimi-k2.5', { modelName: 'moonshotai.kimi-k2.5', modelType: 'llm', tier: 'allround', provider: 'bedrock', active: true }],
  ['gemini-3.1-flash-lite', { modelName: 'gemini-3.1-flash-lite', modelType: 'llm', tier: 'superBudget', provider: 'vertex', active: true }],
  ['gemini-3.5-flash', { modelName: 'gemini-3.5-flash', modelType: 'llm', tier: 'premium', provider: 'vertex', active: true }],
]);

function makeService(): ModelConfigService {
  const svc = new ModelConfigService({} as never);
  vi.spyOn(svc as unknown as { getOrLoadModels: () => Promise<Map<string, unknown>> }, 'getOrLoadModels')
    .mockResolvedValue(MODELS);
  return svc;
}

describe('ModelConfigService.getDefaultModelForTier — allround served by superBudget', () => {
  beforeEach(() => vi.clearAllMocks());

  it('remaps allround → superBudget (Vertex) and never returns the Bedrock model', async () => {
    const model = await makeService().getDefaultModelForTier('llm', 'allround');
    expect(model).toBe('gemini-3.1-flash-lite');
    expect(model).not.toBe('moonshotai.kimi-k2.5');
  });

  it('leaves other tiers untouched', async () => {
    const svc = makeService();
    expect(await svc.getDefaultModelForTier('llm', 'superBudget')).toBe('gemini-3.1-flash-lite');
    expect(await svc.getDefaultModelForTier('llm', 'premium')).toBe('gemini-3.5-flash');
  });
});
