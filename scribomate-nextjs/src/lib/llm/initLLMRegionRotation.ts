/**
 * LLM Region Rotation Initializer
 *
 * Lazy singleton that loads region rotation config from cfg_models
 * and reconfigures the llm-middleware's VertexAI provider singleton.
 *
 * Call ensureLLMRegionRotationInitialized() once before the first LLM call.
 * Subsequent calls are no-ops (returns immediately).
 *
 * @see ttiService.ts → loadRegionRotationConfig() for the TTI equivalent
 */

import {
  llmService,
  VertexAIProvider,
  LLMProvider,
} from '@loonylabs/llm-middleware';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { getLLMRegionRotation } from './llmRegionRotation';
import { logger } from '@/lib/logging';

/** Singleton promise — ensures init runs exactly once */
let initPromise: Promise<void> | null = null;

/**
 * Ensure the LLM middleware's Vertex AI provider is configured with
 * region rotation from the database. Safe to call multiple times —
 * only the first call triggers the async DB lookup.
 */
export function ensureLLMRegionRotationInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = doInit();
  }
  return initPromise;
}

/**
 * Reset singleton for testing. Not exported from index.
 */
export function resetLLMRegionRotationForTesting(): void {
  initPromise = null;
}

async function doInit(): Promise<void> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    logger.warn('[LLM] Missing Supabase env vars — skipping region rotation init', {
      context: 'initLLMRegionRotation',
    });
    return;
  }

  const supabase = createClient<Database>(supabaseUrl, serviceRoleKey);
  const dbConfig = await getLLMRegionRotation(supabase);

  if (!dbConfig) {
    logger.info('[LLM] No regionRotation config found in cfg_models for Vertex AI LLM models — rotation disabled', {
      context: 'initLLMRegionRotation',
    });
    return;
  }

  // Replace the default VertexAI provider with one that has region rotation
  const regionRotation = {
    regions: dbConfig.regions,
    fallback: dbConfig.fallback,
    alwaysTryFallback: dbConfig.alwaysTryFallback ?? true,
  };

  llmService.registerProvider(
    LLMProvider.VERTEX_AI,
    new VertexAIProvider({ regionRotation }),
  );

  logger.info('[LLM] Region rotation initialized from cfg_models', {
    context: 'initLLMRegionRotation',
    metadata: {
      regions: dbConfig.regions,
      fallback: dbConfig.fallback,
    },
  });
}
