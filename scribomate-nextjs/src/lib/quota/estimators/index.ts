/**
 * Barrel for credit cost estimators.
 *
 * Every operation type that bills credits MUST go through one of these
 * estimators (estimateTTSCredits, estimateTTICredits, estimateTTVCredits,
 * estimateLLMCredits). Both the route's pre-flight quota check AND the
 * worker's actual deduction call the same function — this is the structural
 * invariant that prevents drift between gate and billing.
 *
 * The drift-test (tests/unit/quota/estimators-vs-worker.test.ts) asserts
 * this invariant programmatically for N random inputs.
 */

export { estimateTTSCredits } from './tts';
export type { EstimateTTSCreditsArgs } from './tts';

export { estimateTTICredits } from './tti';
export type { EstimateTTICreditsArgs } from './tti';

export { estimateTTVCredits } from './ttv';
export type { EstimateTTVCreditsArgs } from './ttv';

export { estimateLLMCredits } from './llm';
export type { EstimateLLMCreditsArgs } from './llm';
