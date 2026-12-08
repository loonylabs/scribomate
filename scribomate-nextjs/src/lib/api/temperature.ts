/**
 * Temperature Resolution for API Routes
 *
 * Converts temperature presets ('balanced', 'creative', 'wild') to float values
 * using model-specific configuration from the database.
 *
 * Frontend only knows about presets - this is the single point where
 * preset → float conversion happens, using each model's capabilities.
 *
 * @example
 * ```typescript
 * // In any API route:
 * import { resolveTemperature } from '@/lib/api/temperature';
 *
 * const { model, temperaturePreset } = body;
 * const temperature = await resolveTemperature(supabase, model, temperaturePreset);
 *
 * // Pass to UseCase
 * await useCase.execute({
 *   ...params,
 *   temperature, // float value
 * });
 * ```
 */

import { SupabaseClient } from '@supabase/supabase-js';
import {
  ModelConfigService,
  initializeModelConfigService,
} from '@/services/quota/model-config.service';
import type { TemperaturePreset } from '@/shared/types/model-config.types';

// Re-export type for convenience
export type { TemperaturePreset };

/**
 * Singleton ModelConfigService instance for temperature resolution
 * Lazily initialized on first use
 */
let modelConfigService: ModelConfigService | null = null;

/**
 * Get or initialize the ModelConfigService
 * Uses a singleton pattern for efficiency (model data is cached)
 */
function getOrInitService(supabase: SupabaseClient): ModelConfigService {
  if (!modelConfigService) {
    modelConfigService = initializeModelConfigService(supabase);
  }
  return modelConfigService;
}

/**
 * Resolve temperature preset to float value for a specific model
 *
 * This is the main function to use in API routes. It:
 * 1. Loads the model's capabilities from DB (cached)
 * 2. Uses model-specific preset values if available
 * 3. Falls back to default preset values if not configured
 *
 * @param supabase - Supabase client for DB access
 * @param modelName - The model being used (e.g., 'gemini-3-flash-preview')
 * @param preset - Temperature preset from request (defaults to 'balanced')
 * @returns Float temperature value to pass to LLM
 *
 * @example
 * ```typescript
 * // 'creative' might be 1.0 for Gemini but 0.9 for Claude
 * const temperature = await resolveTemperature(supabase, 'gemini-3-flash', 'creative');
 * ```
 */
export async function resolveTemperature(
  supabase: SupabaseClient,
  modelName: string,
  preset: TemperaturePreset = 'balanced'
): Promise<number> {
  const service = getOrInitService(supabase);
  return service.resolveTemperature(modelName, preset);
}
