/**
 * Quota System Public API
 *
 * After the R42-Closure-Sweep this barrel only re-exports the small
 * surface that survived: pre-flight quota checks + the
 * `QuotaExceededError` type still used by `handleAPIError` (HTTP 402).
 *
 * Per-LLM-call quota tracking is handled by `LLMJobOrchestrator` /
 * `runStandaloneLLMJob` instead — see `src/lib/services/jobs/`.
 */

// Cache
export {
  getModelConfigCached,
  refreshModelConfigCache,
  getModelConfigCacheStats,
} from './model-config-cache';

// Pre-flight check + types
export { checkUserQuota, type UserQuota } from './checkQuota';
export { QuotaExceededError } from './errors';
