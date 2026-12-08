/**
 * WorldLore API Schemas
 *
 * Zod validation schemas for WorldLore API endpoints:
 * - validate: Validate content against WorldLore
 * - extract-facts: Extract facts from written content
 *
 * @since WorldLore Feature - Enhanced World Building
 */

import { z } from 'zod';
import { localeSchema } from './common.schema';
import { reasoningEffortSchema, temperaturePresetSchema } from './ai.schema';
import { LORE_INPUT_LIMITS } from '@/types/world-lore.types';

// =============================================================================
// WorldLore Sub-Schemas
// =============================================================================

/**
 * LoreRule schema
 */
const loreRuleSchema = z.object({
  id: z.string(),
  rule: z.string(),
  category: z.enum(['magic', 'physics', 'society', 'technology', 'other']),
  immutable: z.boolean(),
});

/**
 * LorePlace schema
 */
const lorePlaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
});

/**
 * LoreFact schema
 */
const loreFactSchema = z.object({
  id: z.string(),
  fact: z.string(),
  category: z.enum(['name', 'event', 'relationship', 'detail']),
  source: z.object({
    episodeNumber: z.number(),
    sectionTitle: z.string().optional(),
  }),
});

/**
 * LoreNamingConventions schema
 */
const loreNamingConventionsSchema = z.object({
  characters: z.string().optional(),
  places: z.string().optional(),
});

/**
 * Full WorldLore schema
 */
export const worldLoreSchema = z.object({
  premise: z.string(),
  rules: z.array(loreRuleSchema),
  places: z.array(lorePlaceSchema),
  namingConventions: loreNamingConventionsSchema.optional(),
  facts: z.array(loreFactSchema),
});

/**
 * SectionContext schema
 */
const sectionContextSchema = z.object({
  title: z.string().min(1, 'Section title is required'),
  episodeNumber: z.number().int().positive('Episode number must be positive'),
});

// =============================================================================
// Validate Request Schema
// =============================================================================

/**
 * Request body for /api/ai/world-lore/validate
 */
export const worldLoreValidateRequestSchema = z.object({
  // Model selection
  model: z.string().optional(),
  temperaturePreset: temperaturePresetSchema.optional(),
  reasoningEffort: reasoningEffortSchema.optional(),

  // Book context
  bookId: z.string().uuid().optional(),
  bookLanguage: localeSchema.optional().default('de'),

  // Validation input
  worldLore: worldLoreSchema,
  draftContent: z
    .string()
    .min(1, 'Draft content is required')
    .max(LORE_INPUT_LIMITS.MAX_DRAFT_CONTENT_LENGTH, `Draft content must not exceed ${LORE_INPUT_LIMITS.MAX_DRAFT_CONTENT_LENGTH} characters`),
  sectionContext: sectionContextSchema,
});

export type WorldLoreValidateRequestInput = z.infer<typeof worldLoreValidateRequestSchema>;

// =============================================================================
// Extract Facts Request Schema
// =============================================================================

/**
 * Request body for /api/ai/world-lore/extract-facts
 */
export const worldLoreExtractFactsRequestSchema = z.object({
  // Model selection
  model: z.string().optional(),
  temperaturePreset: temperaturePresetSchema.optional(),
  reasoningEffort: reasoningEffortSchema.optional(),

  // Book context
  bookId: z.string().uuid().optional(),
  bookLanguage: localeSchema.optional().default('de'),

  // Extraction input
  worldLore: worldLoreSchema,
  sectionContent: z
    .string()
    .min(1, 'Section content is required')
    .max(LORE_INPUT_LIMITS.MAX_SECTION_CONTENT_LENGTH, `Section content must not exceed ${LORE_INPUT_LIMITS.MAX_SECTION_CONTENT_LENGTH} characters`),
  sectionContext: sectionContextSchema,
});

export type WorldLoreExtractFactsRequestInput = z.infer<typeof worldLoreExtractFactsRequestSchema>;
