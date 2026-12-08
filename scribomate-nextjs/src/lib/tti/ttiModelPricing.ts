/**
 * TTI Model Config Helper
 *
 * Looks up per-image pricing, middleware model ID, and region rotation
 * config from cfg_models.
 * Used by API routes (pricing) and ttiService (region rotation).
 *
 * @since TTI Model Selection Feature
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { RegionRotationConfigDB } from '@/shared/types/model-config.types';

/** Fallbacks for a row whose capabilities lack pricing / middlewareModelId */
const DEFAULT_PER_IMAGE_DOLLARS = 0.039;
const DEFAULT_MIDDLEWARE_MODEL_ID = 'gemini-flash-image';

export interface TTIModelPricingInfo {
  /** Cost per generated image (1st MP / base) in USD */
  perImageDollars: number;
  /**
   * Surcharge per reference image in USD. Only set for models with
   * megapixel + reference-image pricing (FLUX.2 [pro]: $0.015/ref).
   * Absent/0 for flat-priced models (Gemini, FLUX.1). The real per-call
   * cost is `perImageDollars + perReferenceImageDollars × referenceImageCount`.
   */
  perReferenceImageDollars?: number;
  /** Middleware model ID for TTI service — what the request sends to the tti-middleware */
  middlewareModelId: string;
  /**
   * cfg_models.model_name of the resolved model (Google's model ID, e.g.
   * 'gemini-3.1-flash-image'). Billing and job metadata record THIS name:
   * bill_usage_view joins cfg_models by it. Never record `middlewareModelId`
   * or the middleware's `usage.modelId` there (guard:
   * tests/unit/tti/imageModelNameGuard.test.ts).
   */
  dbModelName: string;
}

/**
 * Look up TTI model pricing from cfg_models.
 *
 * @param supabase - Supabase client (service role recommended)
 * @param dbModelName - Model name from cfg_models (e.g., 'gemini-3.1-flash-image')
 * @returns Pricing info with perImageDollars and middlewareModelId
 * @throws Error if model not found or pricing data missing
 */
export async function getTTIModelPricing(
  supabase: SupabaseClient,
  dbModelName: string
): Promise<TTIModelPricingInfo> {
  const { data, error } = await supabase
    .from('cfg_models')
    .select('capabilities')
    .eq('model_name', dbModelName)
    .eq('model_type', 't2image')
    .eq('active', true)
    .single();

  if (error || !data) {
    throw new Error(`TTI model not found: ${dbModelName}`);
  }

  return toPricingInfo(data.capabilities as Record<string, unknown>, dbModelName);
}

function toPricingInfo(capabilities: Record<string, unknown>, dbModelName: string): TTIModelPricingInfo {
  const pricing = capabilities?.pricing as { perImage?: number; perReferenceImage?: number } | undefined;
  const middlewareModelId = (capabilities?.middlewareModelId as string) || DEFAULT_MIDDLEWARE_MODEL_ID;
  const perImageDollars = pricing?.perImage ?? DEFAULT_PER_IMAGE_DOLLARS;
  const perReferenceImageDollars = pricing?.perReferenceImage ?? 0;

  return { perImageDollars, perReferenceImageDollars, middlewareModelId, dbModelName };
}

/** The default image model: the active t2image row in tier 'standard'. */
async function getStandardTTIRow(
  supabase: SupabaseClient,
): Promise<{ model_name: string; capabilities: Record<string, unknown> }> {
  const { data, error } = await supabase
    .from('cfg_models')
    .select('model_name, capabilities')
    .eq('model_type', 't2image')
    .eq('tier', 'standard')
    .eq('active', true)
    .single();

  if (error || !data) {
    throw new Error('No active standard-tier t2image model in cfg_models');
  }
  return data as { model_name: string; capabilities: Record<string, unknown> };
}

/**
 * Pricing of the default image model, for requests that name no model.
 *
 * Read from cfg_models (tier 'standard'), so switching the default image model
 * is a cfg_models change. The code constant this replaces would have kept
 * requests without a model on the old model — at the old price — once the
 * user-facing model changed (found before the 2026-10-15 switch went live).
 *
 * @throws Error if no active standard-tier t2image model exists
 */
export async function getDefaultTTIPricing(supabase: SupabaseClient): Promise<TTIModelPricingInfo> {
  const row = await getStandardTTIRow(supabase);
  return toPricingInfo(row.capabilities, row.model_name);
}

/**
 * Pinned Vertex region of the default image model (`capabilities.region`),
 * e.g. 'eu' for a model served only by the EU multi-region. Null when the row
 * has no pin or no standard-tier model exists.
 */
export async function getDefaultTTIRegion(supabase: SupabaseClient): Promise<string | null> {
  try {
    const row = await getStandardTTIRow(supabase);
    const region = row.capabilities?.region;
    return typeof region === 'string' && region.length > 0 ? region : null;
  } catch {
    return null;
  }
}

/**
 * Look up TTI region rotation config from cfg_models capabilities.
 *
 * Queries the first active T2Image model that has a regionRotation
 * config in its capabilities JSONB. Returns null if no config found
 * (caller should fall back to hardcoded defaults).
 *
 * @param supabase - Supabase client (service role recommended)
 * @returns Region rotation config or null
 */
export async function getTTIRegionRotation(
  supabase: SupabaseClient,
): Promise<RegionRotationConfigDB | null> {
  const { data, error } = await supabase
    .from('cfg_models')
    .select('capabilities')
    .eq('model_type', 't2image')
    .eq('active', true)
    .not('capabilities->regionRotation', 'is', null)
    .limit(1)
    .single();

  if (error || !data) {
    return null;
  }

  const capabilities = data.capabilities as Record<string, unknown>;
  const rotation = capabilities?.regionRotation as RegionRotationConfigDB | undefined;

  if (!rotation?.regions?.length || !rotation?.fallback) {
    return null;
  }

  return rotation;
}
