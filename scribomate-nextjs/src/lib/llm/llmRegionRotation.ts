/**
 * LLM Region Rotation Config Helper
 *
 * Looks up region rotation config from cfg_models for Vertex AI LLM models.
 * Used by initLLMRegionRotation to configure the middleware singleton.
 *
 * Mirrors the TTI pattern in ttiModelPricing.ts → getTTIRegionRotation().
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { RegionRotationConfigDB } from '@/shared/types/model-config.types';

/**
 * Look up LLM region rotation config from cfg_models capabilities.
 *
 * Queries the first active Vertex AI LLM model that has a regionRotation
 * config in its capabilities JSONB. Returns null if no config found
 * (caller should handle gracefully — region rotation is opt-in).
 *
 * @param supabase - Supabase client (service role recommended)
 * @returns Region rotation config or null
 */
export async function getLLMRegionRotation(
  supabase: SupabaseClient,
): Promise<RegionRotationConfigDB | null> {
  const { data, error } = await supabase
    .from('cfg_models')
    .select('capabilities')
    .eq('model_type', 'llm')
    .eq('provider', 'vertex')
    .eq('active', true)
    .not('capabilities->regionRotation', 'is', null)
    .limit(1)
    .single();

  if (error || !data) {
    return null;
  }

  const capabilities = data.capabilities as Record<string, unknown>;
  const rotation = capabilities?.regionRotation as RegionRotationConfigDB | undefined;

  // A config is usable if it has EITHER a regions list OR a fallback. Some
  // models (e.g. gemini-3.1-flash-lite) are only available on the global
  // endpoint, so they ship with `regions: []` + `fallback: "global"` and
  // `alwaysTryFallback: true`. Rejecting those would silently revert to the
  // default us-central1 endpoint and trip 404s.
  const hasRegions = (rotation?.regions?.length ?? 0) > 0;
  const hasFallback = !!rotation?.fallback;
  if (!hasRegions && !hasFallback) {
    return null;
  }

  return rotation!;
}
