/**
 * Model Configuration Cache
 * Hybrid-Architecture: Cached Config + Fresh User Data
 *
 * Model prices change rarely -> Cache with TTL
 * Railway = Persistent Container -> Cache remains active
 */

import { createClient } from '@supabase/supabase-js';
import {
  ModelConfigService,
  initializeModelConfigService,
  getModelConfigService,
} from '@/services/quota/model-config.service';
import {
  CostCalculatorService,
  initializeCostCalculatorService,
  getCostCalculatorService,
} from '@/services/quota/cost-calculator.service';
import { logger } from '@/lib/logging';

let modelConfigCache: ModelConfigService | null = null;
let costCalculatorCache: CostCalculatorService | null = null;
let cacheRefreshedAt: number = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Get cached ModelConfigService instance
 *
 * Uses Service Role key for DB access (server-side only)
 * Cache is refreshed every 5 minutes
 *
 * Usage:
 * ```typescript
 * const modelConfig = await getModelConfigCached();
 * const pricing = await modelConfig.getModelCost('claude-sonnet-4-5-20250902');
 * ```
 */
export async function getModelConfigCached(): Promise<ModelConfigService> {
  const now = Date.now();

  // Cache miss or expired?
  if (!modelConfigCache || (now - cacheRefreshedAt) > CACHE_TTL_MS) {
    // Create admin client with Service Role key for DB access
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY! // Service Role for DB access
    );

    initializeModelConfigService(supabase);
    modelConfigCache = getModelConfigService();
    await modelConfigCache.refreshCache();

    // Also initialize cost calculator since it depends on model config
    initializeCostCalculatorService(modelConfigCache);
    costCalculatorCache = getCostCalculatorService();

    cacheRefreshedAt = now;

    logger.debug('Cache refreshed', { context: 'ModelConfigCache', refreshedAt: new Date().toISOString() });
  }

  return modelConfigCache;
}

/**
 * Get cached CostCalculatorService instance
 *
 * Automatically initializes ModelConfigService if needed
 *
 * Usage:
 * ```typescript
 * const costCalculator = await getCostCalculatorCached();
 * const cost = await costCalculator.calculateLLMCost('claude-sonnet-4-5', 1000, 500);
 * ```
 */
export async function getCostCalculatorCached(): Promise<CostCalculatorService> {
  // Ensure model config (and cost calculator) are initialized
  await getModelConfigCached();

  if (!costCalculatorCache) {
    throw new Error('CostCalculatorService failed to initialize');
  }

  return costCalculatorCache;
}

/**
 * Force refresh the model config cache
 * Useful for admin operations or when model pricing is updated
 */
export async function refreshModelConfigCache(): Promise<void> {
  if (modelConfigCache) {
    await modelConfigCache.refreshCache();
    cacheRefreshedAt = Date.now();
    logger.debug('Cache force-refreshed', { context: 'ModelConfigCache', refreshedAt: new Date().toISOString() });
  } else {
    // Initialize if not yet done
    await getModelConfigCached();
  }
}

/**
 * Get cache statistics for monitoring
 */
export function getModelConfigCacheStats(): {
  isCached: boolean;
  cacheAge: number | null;
  ttlMs: number;
  refreshedAt: string | null;
} {
  return {
    isCached: modelConfigCache !== null && (Date.now() - cacheRefreshedAt) < CACHE_TTL_MS,
    cacheAge: cacheRefreshedAt > 0 ? Date.now() - cacheRefreshedAt : null,
    ttlMs: CACHE_TTL_MS,
    refreshedAt: cacheRefreshedAt > 0 ? new Date(cacheRefreshedAt).toISOString() : null,
  };
}
