/**
 * Mira Cards — Zod Schemas
 *
 * Validation schemas for the Mira Cards feature. Used by:
 *   - API routes under /api/mira-cards/* (Session 2)
 *   - JSON-data structural validation in tests
 *   - RPC return-shape mirroring
 *
 * IMPORTANT: Import these directly from this file (e.g.
 *   `import { cardSchema } from '@/lib/api/schemas/miraCards.schemas'`)
 * NEVER from `@/lib/api` barrel — barrel-import is forbidden for schemas
 * (a change would cascade to 900+ tests; enforced by an ESLint rule in
 * `eslint.config.mjs`).
 */

import { z } from 'zod';
import {
  AFFINITY_TAGS,
  TAGS_PER_CARD_MAX,
  TAGS_PER_CARD_MIN,
} from '@/lib/data/mira-cards/affinity-vocabulary';

// ============================================================================
// Card definitions (static, mirrors cards.json)
// ============================================================================

export const cardArchetypeSchema = z.enum([
  'hero',
  'setting',
  'conflict',
  'object',
  'virtue',
]);

export const cardRaritySchema = z.enum(['common', 'magic', 'epic', 'legendary']);

/**
 * Affinity-Tag for lore injection. Validates against the curated vocabulary
 * in `affinity-vocabulary.ts`. NEVER exposed to user or LLM — internal only.
 */
export const affinityTagSchema = z.enum(
  AFFINITY_TAGS as unknown as readonly [string, ...string[]],
);

export const cardPersonaSchema = z.object({
  /** Eigenname — only on hero + object archetypes. */
  name: z.string().min(1).optional(),
  /** Personal pronoun (Nominativ for DE, subject form for EN) — only on hero + object. */
  pronoun: z.string().min(1).optional(),
  /** One-sentence character strength. */
  strength: z.string().min(1),
  /** One-sentence character weakness / vulnerability. */
  weakness: z.string().min(1),
  /** 1–2 sentence bio. MUST be story-/setting-agnostic so the same persona
   *  works across every hero+setting+conflict combination. */
  bio: z.string().min(1),
});

export const cardI18nSchema = z.object({
  name: z.string().min(1),
  whisper: z.string().min(1),
  persona: cardPersonaSchema.optional(),
});

export const cardSchema = z.object({
  id: z.string().min(1),
  archetype: cardArchetypeSchema,
  rarity: cardRaritySchema,
  symbol: z.string().min(1),
  tone: z.string().min(1),
  image_path: z.string().regex(/^cards\/[a-z0-9-]+\.webp$/),
  /**
   * Affinity-Tags for lore injection (3–5). Validated against the curated
   * vocabulary in `affinity-vocabulary.ts`. Internal matching only — never
   * surfaced to user or LLM.
   */
  tags: z.array(affinityTagSchema).min(TAGS_PER_CARD_MIN).max(TAGS_PER_CARD_MAX),
  i18n: z.object({
    de: cardI18nSchema,
    en: cardI18nSchema,
  }),
});

export const cardsFileSchema = z.object({
  version: z.number(),
  lastUpdated: z.string(),
  feature: z.literal('mira-cards'),
  cards: z.array(cardSchema),
});

// ============================================================================
// Pitch definitions (static, mirrors pitches.json)
// ============================================================================

export const pitchI18nSchema = z.object({
  title: z.string().min(1),
  blurb: z.string().min(1),
});

export const pitchRequiresSchema = z.object({
  hero: z.string().regex(/^hero-/),
  setting: z.string().regex(/^setting-/),
  conflict: z.string().regex(/^conflict-/),
});

export const pitchSchema = z.object({
  id: z.string().min(1),
  ageRange: z.object({
    min: z.number().int().min(2).max(13),
    max: z.number().int().min(2).max(13),
  }),
  durationMin: z.number().int().positive(),
  tone: z.string(),
  mood: z.string(),
  requires: pitchRequiresSchema,
  i18n: z.object({
    de: pitchI18nSchema,
    en: pitchI18nSchema,
  }),
});

export const pitchesFileSchema = z.object({
  version: z.number(),
  lastUpdated: z.string(),
  feature: z.literal('mira-cards'),
  pitches: z.array(pitchSchema),
});

// ============================================================================
// RPC return shapes (mirrors jsonb returns from migration)
// ============================================================================

export const grantStarterPackResultSchema = z.object({
  success: z.literal(true),
  already_granted: z.boolean(),
  card_count: z.number().int().nonnegative(),
  card_ids: z.array(z.string()).optional(),
});

export const dailyPackCardSchema = z.object({
  card_id: z.string(),
  is_duplicate: z.boolean(),
  dust_delta: z.number().int().nonnegative(),
  rarity: cardRaritySchema,
});

export const dailyPackSuccessSchema = z.object({
  success: z.literal(true),
  pack_id: z.string().uuid(),
  was_wonder_day: z.boolean(),
  card_count: z.number().int().min(1).max(2),
  cards: z.array(dailyPackCardSchema),
});

export const dailyPackErrorSchema = z.object({
  success: z.literal(false),
  error_code: z.literal('already_opened_today'),
  message: z.string(),
});

export const dailyPackResultSchema = z.discriminatedUnion('success', [
  dailyPackSuccessSchema,
  dailyPackErrorSchema,
]);

export const upgradeCardSuccessSchema = z.object({
  success: z.literal(true),
  // Bitmask 0..7 — Gold=1, Holo=2, Living=4. After upgrade includes the bit just bought.
  new_upgrade_level: z.number().int().min(1).max(7),
  dust_spent: z.number().int().positive(),
  dust_remaining: z.number().int().nonnegative(),
});

export const upgradeCardErrorSchema = z.object({
  success: z.literal(false),
  error_code: z.enum([
    'invalid_upgrade_flag',
    'card_not_owned',
    'already_owned',
    'insufficient_dust',
  ]),
  message: z.string(),
  dust_required: z.number().int().optional(),
  dust_remaining: z.number().int().optional(),
});

export const upgradeCardResultSchema = z.discriminatedUnion('success', [
  upgradeCardSuccessSchema,
  upgradeCardErrorSchema,
]);

// ============================================================================
// API request schemas (used by routes in Session 2)
// ============================================================================

// Upgrade-flag bitmask values — Gold=1, Holo=2, Living=4. Each independent.
export const upgradeCardRequestSchema = z.object({
  cardId: z.string().min(1),
  upgradeFlag: z.union([z.literal(1), z.literal(2), z.literal(4)]),
});

export const updateKidInfoRequestSchema = z.object({
  name: z.string().min(1).max(40).optional(),
  age: z.number().int().min(2).max(13).optional(),
});

// ============================================================================
// MiraSeed — input for tonight + builder initiate routes
// ============================================================================

export const miraTonightPayloadSchema = z.object({
  pitchId: z.string().min(1),
  /** Optional one-liner from the user („Heute besonders…") that flows into the prompt. */
  freeformPrompt: z.string().max(500).optional(),
  /**
   * Set server-side by the /initiate route after Lore-Injection matching.
   * Clients SHOULD NOT send this; it is accepted in the schema for round-trip
   * symmetry only (e.g. when the seed is re-validated after persistence).
   */
  injectedCardId: z.string().min(1).optional(),
});

export const miraBuilderPayloadSchema = z.object({
  heroId: z.string().regex(/^hero-/),
  settingId: z.string().regex(/^setting-/),
  conflictId: z.string().regex(/^conflict-/),
  optionalObjectId: z.string().regex(/^object-/).optional(),
  optionalVirtueId: z.string().regex(/^virtue-/).optional(),
  freeformPrompt: z.string().max(500).optional(),
  /** Set server-side after Lore-Injection. See miraTonightPayloadSchema for semantics. */
  injectedCardId: z.string().min(1).optional(),
});

export const miraSeedSchema = z
  .object({
    /** Optional — when present, this existing book is used. Otherwise a new book is created. */
    bookId: z.string().uuid().optional(),
    mode: z.enum(['tonight', 'builder']),
    childName: z.string().min(1).max(40),
    childAge: z.number().int().min(2).max(13),
    bookLanguage: z.enum(['de', 'en']),
    tonight: miraTonightPayloadSchema.optional(),
    builder: miraBuilderPayloadSchema.optional(),
  })
  .refine(
    (data) =>
      (data.mode === 'tonight' && !!data.tonight && !data.builder) ||
      (data.mode === 'builder' && !!data.builder && !data.tonight),
    { message: 'Exactly one of `tonight` / `builder` must match the chosen `mode`.' },
  );

export type MiraSeed = z.infer<typeof miraSeedSchema>;
export type MiraTonightPayload = z.infer<typeof miraTonightPayloadSchema>;
export type MiraBuilderPayload = z.infer<typeof miraBuilderPayloadSchema>;

// ============================================================================
// Inferred types
// ============================================================================

export type Card = z.infer<typeof cardSchema>;
export type CardPersona = z.infer<typeof cardPersonaSchema>;
export type Pitch = z.infer<typeof pitchSchema>;
export type CardArchetype = z.infer<typeof cardArchetypeSchema>;
export type CardRarity = z.infer<typeof cardRaritySchema>;
export type DailyPackResult = z.infer<typeof dailyPackResultSchema>;
export type GrantStarterPackResult = z.infer<typeof grantStarterPackResultSchema>;
export type UpgradeCardResult = z.infer<typeof upgradeCardResultSchema>;
