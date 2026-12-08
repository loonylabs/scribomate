/**
 * Test Model Constants — Single Source of Truth for tests
 *
 * After the 20260509 cfg_models tier-and-display refactor, tests should
 * never hardcode model name strings. They reference these constants instead.
 *
 * Updating to a new model (e.g. preview → GA) is a one-line change here.
 */

import type { SimpleTier } from '@/shared/types/model-config.types';

/**
 * The active LLM model name for each SimpleTier slot. Matches the seeded
 * cfg_models rows in the local Supabase database (see supabase/seed.sql
 * + 20260305210000_add_gemini_3_1_flash_lite.sql).
 */
export const MOCK_MODELS: Record<SimpleTier, string> = {
  superBudget: 'gemini-3.1-flash-lite',
  allround: 'gemini-3-flash-preview',
  premium: 'gemini-3.1-pro-preview',
} as const;

/** Convenience alias for tests that want a sensible default. */
export const TEST_MODEL = MOCK_MODELS.superBudget;
