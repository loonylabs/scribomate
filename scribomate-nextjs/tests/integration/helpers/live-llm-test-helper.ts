/**
 * Live LLM Test Helper
 *
 * Provides configuration for integration tests that make real LLM calls.
 * Bypasses Supabase dependency by explicitly providing the provider in requests.
 *
 * Key insight: ScribomateBaseAIUseCase only calls the database to resolve provider
 * IF model is provided but provider is NOT. By providing both, we skip DB lookup.
 *
 * Usage:
 * ```typescript
 * import { TEST_MODEL, TEST_PROVIDER, buildLiveTestRequest } from '../helpers/live-llm-test-helper';
 *
 * const result = await useCase.execute(buildLiveTestRequest({
 *   // ... your request data
 * }));
 * ```
 */

import { LLMProvider } from '@loonylabs/llm-middleware';

/**
 * The test model to use for live LLM calls via Vertex AI.
 * Uses the cheapest EU-hosted model for fast, cost-effective tests.
 * Model names must match cfg_models.model_name in the database.
 *
 * Available models:
 * - 'gemini-3.1-flash-lite-preview' (Super Budget - cheapest, EU)
 * - 'gemini-2.5-flash' (Medium tier, EU)
 * - 'gemini-3-flash-preview' (Allround)
 * - 'gemini-3-pro-preview' (Premium)
 */
import { MOCK_MODELS } from '../../helpers/test-models';
export const TEST_MODEL = MOCK_MODELS.superBudget;
export { MOCK_MODELS };

/**
 * Alternative test model (Gemini 2.5 Flash as fallback)
 */
export const TEST_MODEL_FALLBACK = 'gemini-2.5-flash';

/**
 * The provider to use for test LLM calls.
 * Vertex AI is the direct Google Cloud provider for EU data residency.
 *
 * CRITICAL: By providing both model AND provider, we bypass the database lookup
 * in ScribomateBaseAIUseCase.resolveProviderFromCache()
 */
export const TEST_PROVIDER = LLMProvider.VERTEX_AI;

/**
 * Build a request with model and provider for live LLM tests.
 * This bypasses the Supabase database lookup.
 *
 * @param request - The base request object
 * @param options - Optional overrides for model and provider
 */
export function buildLiveTestRequest<T extends Record<string, unknown>>(
  request: T,
  options?: {
    model?: string;
    provider?: LLMProvider;
  }
): T & { model: string; provider: LLMProvider } {
  return {
    ...request,
    model: options?.model ?? TEST_MODEL,
    provider: options?.provider ?? TEST_PROVIDER,
  };
}

/**
 * Validate that the environment is set up for live LLM tests.
 * Throws if required environment variables are missing.
 */
export function validateLiveLLMEnvironment(): void {
  const requiredEnvVars = ['GOOGLE_CLOUD_PROJECT', 'GOOGLE_CLOUD_LOCATION'];
  const missingEnvVars = requiredEnvVars.filter((v) => !process.env[v]);

  if (missingEnvVars.length > 0) {
    throw new Error(
      `Missing required environment variables for live LLM tests: ${missingEnvVars.join(', ')}\n` +
      `Set GOOGLE_CLOUD_PROJECT and GOOGLE_CLOUD_LOCATION in your .env.local file.`
    );
  }

  console.log(`\n✅ Environment validated for live LLM tests`);
  console.log(`   Model: ${TEST_MODEL}`);
  console.log(`   Provider: ${TEST_PROVIDER}\n`);
}

/**
 * Check if live mode is enabled and environment is valid.
 * Returns true if tests should make real LLM calls.
 */
export function shouldRunLiveLLMTests(): boolean {
  if (process.env.INTEGRATION_TEST_LLM !== 'true') {
    return false;
  }

  try {
    validateLiveLLMEnvironment();
    return true;
  } catch {
    console.warn('⚠️ Live mode enabled but environment is not properly configured');
    return false;
  }
}

/**
 * Log test execution info for debugging
 */
export function logLiveTestStart(testName: string): void {
  console.log(`\n🔥 LIVE TEST: ${testName}`);
  console.log(`   Model: ${TEST_MODEL}`);
  console.log(`   Time: ${new Date().toISOString()}`);
}

/**
 * Log test result for debugging
 */
export function logLiveTestResult(result: {
  inputTokens?: number;
  outputTokens?: number;
  model?: string;
  costDollars?: number;
}): void {
  console.log(`\n📊 Result:`);
  console.log(`   Model: ${result.model || 'unknown'}`);
  console.log(`   Input tokens: ${result.inputTokens || 0}`);
  console.log(`   Output tokens: ${result.outputTokens || 0}`);
  console.log(`   Cost: $${result.costDollars?.toFixed(6) || '0.000000'}`);
}
