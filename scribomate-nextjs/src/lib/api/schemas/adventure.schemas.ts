/**
 * Adventure Mode — Zod Schemas
 *
 * Schemas for /api/adventure/* routes + LLM-output validation for the
 * BUILD/VALIDATE/EXTRACT/PLAY/INTERPRET use cases.
 *
 * IMPORTANT: Import directly from this file, not via `@/lib/api` barrel
 * (test-cascade trap: a schema change re-runs every test that imports the
 * barrel; enforced by an ESLint rule in `eslint.config.mjs`).
 */

import { z } from 'zod';
import {
  miniGameConfigSchema,
  recoveryConfigSchema,
  miniGameOutcomeEnum,
} from './adventure.minigames.schemas';

// Re-export minigame schemas for consumers (legal because they live in a
// separate file — no circular import).
export {
  miniGameConfigSchema,
  recoveryConfigSchema,
  miniGameOutcomeEnum,
  miniGameKindEnum,
  miniGameResultSchema,
} from './adventure.minigames.schemas';

// ============================================================================
// Locale + helpers
// ============================================================================

// Locale-record: at least one locale must be present. In Zod v4,
// `z.record(z.enum(['de','en']), z.string())` enforces BOTH keys (the refine
// never fires because record-level validation rejects missing keys first).
// Using a partial object with a refine is the only shape that actually
// accepts single-locale outputs (the goal of the bilingual-output cleanup).
const localeRecord = z
  .object({
    de: z.string().optional(),
    en: z.string().optional(),
  })
  .refine(
    (r) => r.de !== undefined || r.en !== undefined,
    { message: 'translations record must have at least one locale (de or en)' },
  );

// ============================================================================
// /api/adventure/prep/initiate — Request body
//
// Replaces the former /api/adventure/extract/initiate (single LLM-job).
// The prep pipeline runs extract-section-context (parallel) → extract-hooks
// with maximal book context. Idempotency hash uses only `bookId`,
// so concurrent clicks collapse onto the same pipeline.
// ============================================================================

export const adventurePrepInitiateRequestSchema = z.object({
  bookId: z.string().uuid(),
});

export type AdventurePrepInitiateRequest = z.infer<
  typeof adventurePrepInitiateRequestSchema
>;

// ============================================================================
// AdventureSectionContext — purpose-built section extraction output
//
// Replaces the generic compress-entity output. Every field maps directly
// to a downstream pipeline phase:
//   - characters[].voiceSamples → build-cast.dialogueHints
//   - locations[]              → build-map seeds
//   - items[]                  → build-actions items + interactables
//   - diceMomentSeeds          → build-beats OBSTACLE / DARE candidates
//   - combatPotential          → build-beats COMBAT candidates
//   - knowledgeFacts           → build-beats has-knowledge triggers
//   - moodArc                  → play-turn moodChange events
// ============================================================================

const adventureMoodEnum = z.enum(['peaceful', 'tense', 'mysterious', 'dangerous']);

const sectionCharacterSchema = z.object({
  name: z.string().min(1),
  role: z.string().min(1),
  voiceSamples: z.array(z.string().min(1)).default([]),
  speakingStyle: z.string().nullable().optional().transform((v) => v ?? undefined),
  actionInSection: z.string().nullable().optional().transform((v) => v ?? undefined),
});

const sectionLocationSchema = z.object({
  name: z.string().min(1),
  atmosphere: z.string().nullable().optional().transform((v) => v ?? undefined),
  sensoryAnchors: z.array(z.string().min(1)).default([]),
  interactionHints: z.array(z.string().min(1)).default([]),
});

const sectionItemSchema = z.object({
  name: z.string().min(1),
  description: z.string().nullable().optional().transform((v) => v ?? undefined),
  purpose: z.string().nullable().optional().transform((v) => v ?? undefined),
  symbolism: z.string().nullable().optional().transform((v) => v ?? undefined),
});

export const adventureSectionContextSchema = z.object({
  // — Plot & Subtext —
  plotProgression: z.string().min(1),
  innerMotivation: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  startMood: adventureMoodEnum,
  endMood: adventureMoodEnum,
  moodTransitionTrigger: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),

  // — Characters with voice anchors —
  characters: z.array(sectionCharacterSchema).default([]),

  // — Locations as interactable anchors —
  locations: z.array(sectionLocationSchema).default([]),

  // — Items as game-mechanic anchors —
  items: z.array(sectionItemSchema).default([]),

  // — Adventure-specific mining —
  diceMomentSeeds: z.array(z.string().min(1)).default([]),
  combatPotential: z
    .object({
      opponent: z.string().min(1),
      conflictNature: z.string().min(1),
    })
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  knowledgeFacts: z.array(z.string().min(1)).default([]),

  // — Themes & turning point —
  themes: z.array(z.string().min(1)).default([]),
  emotionalTurningPoint: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),

  // — Cross-section continuity —
  setsUpForNext: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  paysBackFromPrevious: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
});

export type AdventureSectionContextLLMOutput = z.infer<
  typeof adventureSectionContextSchema
>;

// ============================================================================
// /api/adventure/build/initiate — Request body
// ============================================================================

export const adventureBuildInitiateRequestSchema = z.object({
  bookId: z.string().uuid(),
  /** Stable hook identifier from book_data.adventures.hooks[].id */
  hookId: z.string().min(1),
});

export type AdventureBuildInitiateRequest = z.infer<
  typeof adventureBuildInitiateRequestSchema
>;

// ============================================================================
// BUILD pass 1 output — beats + win/fail conditions
// ============================================================================

export const beatTypeEnum = z.enum([
  'HOOK',
  'DISCOVERY',
  'OBSTACLE',
  'HELP',
  'COMBAT',
  'CLIMAX',
  'RESOLUTION',
]);

export const dareDifficultyEnum = z.enum(['easy', 'medium', 'hard']);

/**
 * LLM-side difficulty slot — optional with default. The LLM no longer emits
 * `difficulty`; `buildActionsHelpers.apply*Difficulty` writes it after the
 * pass per the code-side `difficultyResolver` curve. The default is a
 * parse-time placeholder and gets overwritten before skeleton assembly.
 */
const llmDifficultyField = dareDifficultyEnum.optional().default('medium');

// ============================================================================
// BeatCompletionTrigger — recursive predicate schema
// ============================================================================

export const npcStatusEnumLocal = z.enum([
  'friendly',
  'neutral',
  'hostile',
  'defeated',
  'gone',
]);

/**
 * Recursive Zod schema for BeatCompletionTrigger. Uses z.lazy to support the
 * recursive `all-of` / `any-of` composites. Mirror of the TypeScript union in
 * adventure.types.ts; keep both in sync.
 */
export const beatCompletionTriggerSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.object({
      kind: z.literal('has-item'),
      itemIds: z.array(z.string().min(1)).min(1),
    }),
    z.object({
      kind: z.literal('has-knowledge'),
      factIds: z.array(z.string().min(1)).min(1),
    }),
    z.object({
      kind: z.literal('visited-location'),
      locationIds: z.array(z.string().min(1)).min(1),
    }),
    z.object({
      kind: z.literal('npc-status'),
      npcId: z.string().min(1),
      status: npcStatusEnumLocal,
    }),
    z.object({
      kind: z.literal('combat-won'),
      opponentNpcId: z.string().min(1),
    }),
    z.object({
      kind: z.literal('all-of'),
      triggers: z.array(beatCompletionTriggerSchema),
    }),
    z.object({
      kind: z.literal('any-of'),
      triggers: z.array(beatCompletionTriggerSchema),
    }),
  ]),
);

const buildBeatBaseSchema = z.object({
  id: z.number().int().positive(),
  type: beatTypeEnum,
  title: localeRecord,
  summary: localeRecord,
  completionCriteria: z.string(),
  completion: beatCompletionTriggerSchema,
  requiredItems: z
    .array(z.string())
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  requiredKnowledge: z
    .array(z.string())
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  gateMessage: localeRecord
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  startLocationId: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
});

const buildCombatBeatSchema = buildBeatBaseSchema.extend({
  type: z.literal('COMBAT'),
  opponentNpcId: z.string(),
  requiredSuccesses: z.number().int().positive(),
  maxAttempts: z.number().int().positive(),
  difficulty: llmDifficultyField,
  /**
   * Optional Mini-Game played per Combat-Attempt. Same mini-game across all
   * attempts (V1 simplification). If absent, the engine falls back to the
   * legacy pure-W6 dice path.
   */
  combatMinigame: miniGameConfigSchema.nullable().optional().transform(
    (v) => v ?? undefined,
  ),
});

// Non-combat variant: every beat-type EXCEPT 'COMBAT'. Forcing the type-enum
// to exclude 'COMBAT' here is what makes the discriminatedUnion below pick
// the right schema unambiguously — a `{ type: 'COMBAT', ... }` lacking
// opponentNpcId etc. is routed to the combat branch and surfaces the real
// missing-field error (instead of the union-fallback masking it as a
// `type: Invalid option` error, which used to be the case under z.union).
const buildNonCombatBeatSchema = buildBeatBaseSchema.extend({
  type: z.enum(['HOOK', 'DISCOVERY', 'OBSTACLE', 'HELP', 'CLIMAX', 'RESOLUTION']),
});

// Zod 4 supports z.enum as a discriminator. discriminatedUnion gives clean,
// targeted error paths (e.g. `beats[4].combatMinigame.difficulty`) instead of
// the union-fallback noise — which empirically masked the real cause of the
// 2026-05-17 build-beats schema-fail (sanitizeMalformedBeats now repairs the
// most common drift before this schema sees the data).
export const buildBeatSchema = z.discriminatedUnion('type', [
  buildCombatBeatSchema,
  buildNonCombatBeatSchema,
]);

// ============================================================================
// ID Manifest — beats declares the canonical vocabulary
// ============================================================================

/**
 * The manifest beats-pass emits alongside the beats themselves. EVERY id
 * referenced anywhere in `beats[].completion` or `beats[].requiredItems`
 * MUST appear here, with a short hint that describes what world / actions
 * passes should materialise. Subsequent passes are contractually bound to
 * reuse exactly these IDs — they may add MORE NPCs/Items/Locations/Facts,
 * but they may not invent alternate IDs for the ones the beats declared.
 */
const manifestNpcSchema = z.object({
  id: z.string().min(1),
  roleHint: z.string(),
});
const manifestLocationSchema = z.object({
  id: z.string().min(1),
  biomeHint: z.string().nullable().optional().transform((v) => v ?? undefined),
});
const manifestItemSchema = z.object({
  id: z.string().min(1),
  purposeHint: z.string(),
});
const manifestFactSchema = z.object({
  id: z.string().min(1),
  summaryHint: z.string(),
});

export const beatManifestSchema = z.object({
  npcs: z.array(manifestNpcSchema).default([]),
  locations: z.array(manifestLocationSchema).default([]),
  items: z.array(manifestItemSchema).default([]),
  facts: z.array(manifestFactSchema).default([]),
});

export type BeatManifest = z.infer<typeof beatManifestSchema>;

export const buildBeatsOutputSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  winCondition: localeRecord,
  failCondition: localeRecord,
  beats: z.array(buildBeatSchema).min(3).max(9),
  startBeatId: z.number().int().positive(),
  /** Hints for the World pass — terse, free-form. */
  worldOutlineHints: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  /** Canonical ID vocabulary — see beatManifestSchema docstring. */
  manifest: beatManifestSchema,
});

export type BuildBeatsOutput = z.infer<typeof buildBeatsOutputSchema>;

// ============================================================================
// BUILD pass 2 output — NPCs + locations
// ============================================================================

export const npcStatusEnum = z.enum([
  'friendly',
  'neutral',
  'hostile',
  'defeated',
  'gone',
]);

/**
 * Outer geographic context of a location — drives map background coloring.
 * Even indoor spaces inherit the surrounding biome (a ship's cabin at sea
 * is `water`; a smithy in a mountain village is `mountain` or `urban`
 * depending on narrative emphasis).
 */
export const biomeEnum = z.enum([
  'water',     // sea, lake, river, on a ship
  'forest',    // woods, jungle
  'plains',    // meadows, fields, grasslands
  'mountain',  // mountains, cliffs (incl. caves IN mountains)
  'urban',     // village, town, market, street
  'desert',    // sand, dunes, steppe
  'snow',      // tundra, ice, snow landscape
  'sky',       // clouds, flying ships, peaks above clouds
]);
export type Biome = z.infer<typeof biomeEnum>;

// LLM frequently emits explicit `null` for fields that mean "not applicable"
// (bookEntityId, narration, etc). Accept null and normalize to undefined.
const nullableOptionalString = z
  .string()
  .nullable()
  .optional()
  .transform((v) => v ?? undefined);

const buildNpcSchema = z.object({
  id: z.string().min(1),
  name: localeRecord,
  role: localeRecord,
  bookEntityId: nullableOptionalString,
  dialogueHints: localeRecord,
  initialStatus: npcStatusEnum,
});

const buildLocationSchema = z.object({
  id: z.string().min(1),
  name: localeRecord,
  description: localeRecord,
  npcIds: z.array(z.string()),
  connectionIds: z.array(z.string()),
  /** Interactable IDs only — actual Interactable definitions come from BUILD pass 3. */
  interactableIds: z.array(z.string()).default([]),
  /** Outer geographic context — drives map background color. Defaults to plains. */
  biome: biomeEnum.default('plains'),
  /**
   * Optional beat-gate: location is only enterable once the player has reached
   * this beat. Omit (or null) for always-accessible locations.
   */
  requiredBeatId: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
});

// Build-Map produces locations WITHOUT npcIds because NPC placement is captured
// in a separate `npcPlacements` Record. Forcing the LLM to enumerate every NPC
// as a key in that Record physically prevents the orphan-npc class of bugs
// (LLM "forgetting" to assign an NPC to any location).
const buildLocationWithoutNpcsSchema = z.object({
  id: z.string().min(1),
  name: localeRecord,
  description: localeRecord,
  connectionIds: z.array(z.string()),
  interactableIds: z.array(z.string()).default([]),
  biome: biomeEnum.default('plains'),
  requiredBeatId: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
});

/** BUILD pass 2a — Cast (NPCs only, no locations / no placement). */
export const buildCastOutputSchema = z.object({
  npcs: z.array(buildNpcSchema),
});

export type BuildCastOutput = z.infer<typeof buildCastOutputSchema>;

/**
 * BUILD pass 2b — Map (locations + NPC placement).
 *
 * `npcPlacements` is a Record<npcId, locationId>. The orchestrator validates
 * completeness against the Cast pass (`validateCastPlacementsComplete`) before
 * assembling the legacy `BuildWorldOutput` shape consumed by Build-Actions.
 */
export const buildMapOutputSchema = z.object({
  locations: z.array(buildLocationWithoutNpcsSchema).min(1),
  startLocationId: z.string().min(1),
  npcPlacements: z.record(z.string(), z.string()),
});

export type BuildMapOutput = z.infer<typeof buildMapOutputSchema>;

/**
 * Assembly target — consumed unchanged by Build-Actions. Produced by the
 * orchestrator after merging Cast + Map results (npcs from Cast,
 * locations from Map with npcIds[] populated from npcPlacements).
 */
export const buildWorldOutputSchema = z.object({
  npcs: z.array(buildNpcSchema),
  locations: z.array(buildLocationSchema).min(1),
  startLocationId: z.string().min(1),
});

export type BuildWorldOutput = z.infer<typeof buildWorldOutputSchema>;

// ============================================================================
// BUILD pass 3 output — items + interactables (canned actions)
// ============================================================================

const buildItemSchema = z.object({
  id: z.string().min(1),
  name: localeRecord,
  description: localeRecord,
  purpose: z.enum(['critical', 'optional', 'reward']),
  // Accept 0 (LLM-shorthand for "no beat") and normalize to undefined so the
  // engine treats it like an unset field. The prompt asks to omit the field
  // for non-critical items, but Gemini frequently sends `0` anyway.
  requiredForBeat: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .transform((v) => (v && v > 0 ? v : undefined)),
  pickupable: z.boolean(),
  initialLocation: z.string().min(1),
});

const actionOutcomeSchema = z.object({
  // The LLM frequently emits `"narration": null` (the prompt example even
  // shows that form for "no narration"). Accept null + transform to
  // undefined so downstream code only deals with one shape.
  narration: localeRecord
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  // events is technically required, but the LLM occasionally emits an
  // outcome with only `narration` and no `events` key at all (live
  // observation: Tom adventure, dornenbusch_ente.onPartial). Accept the
  // missing-events case and default to an empty array — narration is
  // already enough to render a no-op outcome.
  events: z.array(z.record(z.string(), z.any())).optional().default([]),
});

/**
 * Verb-slot in `gateOverrides`. Accepts either the canonical
 * locale-record OR an ActionOutcome shape (LLM cross-pollination from
 * dare/useCombination). Both normalise to a locale-record.
 */
const gateOverrideValueSchema = z
  .union([
    localeRecord,
    z
      .object({
        narration: localeRecord,
        events: z.array(z.record(z.string(), z.any())).optional(),
      })
      .transform((v) => v.narration),
  ])
  .nullable()
  .optional()
  .transform((v) => v ?? undefined);

/**
 * Interactable DARE schema (discriminated union by `kind`).
 *
 * 2026-05-17 split: this schema lives standalone now. The LLM-output of
 * build-interactables (Pass A) does NOT emit `dare` — instead Pass B
 * (build-dares) emits an array of `{ interactableId, dare }` definitions
 * that the orchestrator merges back onto the interactables before
 * post-processing. The persisted AdventureSkeleton form (consumed by
 * turnEngine + DB queries) remains identical: `interactable.dare` inline.
 */
export const interactableDareSchema = z.discriminatedUnion('kind', [
  // kind: 'minigame' — outcome routes onSuccess/Partial/Fail like dice
  z.object({
    kind: z.literal('minigame'),
    minigame: miniGameConfigSchema,
    onSuccess: actionOutcomeSchema,
    onPartial: actionOutcomeSchema.nullable().optional().transform(
      (v) => v ?? { events: [] as Array<Record<string, unknown>> },
    ),
    onFail: actionOutcomeSchema.nullable().optional().transform(
      (v) => v ?? { events: [] as Array<Record<string, unknown>> },
    ),
  }),
  // kind: 'dice' — classic W6 roll with mandatory recoveryOnFail
  z.object({
    kind: z.literal('dice'),
    difficulty: llmDifficultyField,
    onSuccess: actionOutcomeSchema,
    // LLM (especially Flash-Preview) sometimes omits onPartial / onFail.
    // Default to a no-op outcome so a missing branch doesn't kill the
    // whole build over a stylistic choice — the engine handles `[]` events
    // exactly the same as "branch not present".
    onPartial: actionOutcomeSchema.nullable().optional().transform(
      (v) => v ?? { events: [] as Array<Record<string, unknown>> },
    ),
    onFail: actionOutcomeSchema.nullable().optional().transform(
      (v) => v ?? { events: [] as Array<Record<string, unknown>> },
    ),
    recoveryOnFail: recoveryConfigSchema,
  }),
]);

export type InteractableDare = z.infer<typeof interactableDareSchema>;

/**
 * Pass-A LLM-output schema for hotspots (without dare).
 * Pass B (build-dares) emits DAREs separately and the orchestrator merges them.
 */
const interactableBaseSchema = z.object({
  id: z.string().min(1),
  name: localeRecord,
  // LLM frequently emits the canned/fallback variants with subtle wrapper
  // differences. Accept all three forms and normalize at the boundary:
  //   - canned:   { text: { de, en } }
  //   - fallback: { llmFallback: true }
  //   - nested:   { text: { llmFallback: true } }   (Gemini shorthand)
  look: z
    .union([
      z.object({ text: localeRecord }),
      z.object({ llmFallback: z.literal(true) }),
      z
        .object({ text: z.object({ llmFallback: z.literal(true) }) })
        .transform(() => ({ llmFallback: true as const })),
    ]),
  useCombinations: z
    .record(z.string(), actionOutcomeSchema)
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  removeAfterUse: z
    .boolean()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  /** Which location this interactable belongs to. */
  locationId: z.string().min(1),
  /**
   * Phase F.3 — hotspot tier (required). Renamed from `purpose` to `tier`
   * to avoid LLM-confusion with the Item.purpose field (which has a
   * different value set: 'critical' | 'optional' | 'reward').
   *   - 'chain'      → part of the main quest chain
   *   - 'flavor'     → atmospheric LOOK-only hotspot, has NO useCombinations
   *                    nor dare (validator enforces). USE/DARE/TAKE/GIVE
   *                    return defaultGateMessage.
   *   - 'easter-egg' → small reactive moment outside the main chain (must
   *                    carry at least 1 useCombinations entry or a dare).
   */
  tier: z.enum(['chain', 'flavor', 'easter-egg']),
  /**
   * Phase F.3 — single canned gate text used when a verb-mismatch happens
   * on this hotspot (e.g. DARE on a wind, GIVE on a stone). Verb-agnostic,
   * hotspot-specific. BUILD generates one per interactable.
   */
  defaultGateMessage: localeRecord,
  /**
   * Phase F.3 — verb-specific override (BUILD may emit when a particular
   * verb deserves a more specific line). Engine picks the override before
   * falling back to defaultGateMessage.
   *
   * Each verb-slot accepts EITHER the canonical locale-record
   * `{ de, en }` OR an ActionOutcome `{ narration: { de, en }, events }`
   * (LLM cross-pollination — it sometimes copies the dare/useCombo shape
   * into gateOverrides). The transformer normalises both to a
   * locale-record so downstream code only deals with one shape.
   */
  gateOverrides: z
    .object({
      TAKE: gateOverrideValueSchema,
      GIVE: gateOverrideValueSchema,
      TALK: gateOverrideValueSchema,
      DARE: gateOverrideValueSchema,
      USE: gateOverrideValueSchema,
    })
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
});

/**
 * Player-Self block (Phase E). Same building blocks as Interactable plus
 * a new talkSeeds list. Optional in BuildActionsOutput for backward-compat —
 * older builds (and small adventures where Pass-3 has no introspection
 * content) skip this entirely. Engine + frontend tolerate absence.
 */
const playerSelfTriggerConditionSchema = z
  .object({
    currentBeatId: z.number().int().positive().nullable().optional()
      .transform((v) => v ?? undefined),
    requiredKnowledge: z.array(z.string()).nullable().optional()
      .transform((v) => v ?? undefined),
  })
  .nullable()
  .optional()
  .transform((v) => v ?? undefined);

const playerSelfDareSchema = z.discriminatedUnion('kind', [
  // kind: 'minigame'
  z.object({
    kind: z.literal('minigame'),
    id: z.string().min(1),
    triggerCondition: playerSelfTriggerConditionSchema,
    minigame: miniGameConfigSchema,
    onSuccess: actionOutcomeSchema,
    onPartial: actionOutcomeSchema.nullable().optional().transform(
      (v) => v ?? { events: [] as Array<Record<string, unknown>> },
    ),
    onFail: actionOutcomeSchema.nullable().optional().transform(
      (v) => v ?? { events: [] as Array<Record<string, unknown>> },
    ),
  }),
  // kind: 'dice' — classic W6 with mandatory recoveryOnFail
  z.object({
    kind: z.literal('dice'),
    id: z.string().min(1),
    triggerCondition: playerSelfTriggerConditionSchema,
    difficulty: llmDifficultyField,
    onSuccess: actionOutcomeSchema,
    onPartial: actionOutcomeSchema.nullable().optional().transform(
      (v) => v ?? { events: [] as Array<Record<string, unknown>> },
    ),
    onFail: actionOutcomeSchema.nullable().optional().transform(
      (v) => v ?? { events: [] as Array<Record<string, unknown>> },
    ),
    recoveryOnFail: recoveryConfigSchema,
  }),
]);

const playerSelfTalkSeedSchema = z.object({
  id: z.string().min(1),
  triggerCondition: z
    .object({
      currentBeatId: z.number().int().positive().nullable().optional()
        .transform((v) => v ?? undefined),
      requiredKnowledge: z.array(z.string()).nullable().optional()
        .transform((v) => v ?? undefined),
    })
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  response: localeRecord,
  // LLM frequently emits `factId` here (cross-pollination from the
  // knowledgeGained-event shape) instead of `id`. Accept both and
  // normalise to `{ id, summary }`.
  revealsKnowledge: z
    .union([
      z.object({ id: z.string().min(1), summary: localeRecord }),
      z
        .object({ factId: z.string().min(1), summary: localeRecord })
        .transform((v) => ({ id: v.factId, summary: v.summary })),
    ])
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
});

export const playerSelfSchema = z.object({
  name: localeRecord,
  bookEntityId: nullableOptionalString,
  archetype: localeRecord.nullable().optional().transform((v) => v ?? undefined),
  look: z.union([
    z.object({ text: localeRecord }),
    z.object({ llmFallback: z.literal(true) }),
    z
      .object({ text: z.object({ llmFallback: z.literal(true) }) })
      .transform(() => ({ llmFallback: true as const })),
  ]),
  useCombinations: z
    .record(z.string(), actionOutcomeSchema)
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  dares: z.array(playerSelfDareSchema).nullable().optional()
    .transform((v) => v ?? undefined),
  talkSeeds: z.array(playerSelfTalkSeedSchema).nullable().optional()
    .transform((v) => v ?? undefined),
});

// ============================================================================
// BUILD pass 3a/3b/3c outputs — split of the former buildActionsOutputSchema.
//
// The single build-actions pass produced items + interactables + playerSelf in
// one ~5-10k-token LLM call with ~12 hard constraints. Field-drops on long
// arrays, semantic mis-classifications (item vs NPC), and missed floors became
// systematic. The split keeps each pass below ~30k tokens and at most ~5
// constraints. Items pass runs first; interactables receives the realised
// items as input (so useCombinations-keys are validated against real IDs);
// self receives items + manifest.facts. assembleSkeleton glues the 3 outputs.
// ============================================================================

export const buildItemsOutputSchema = z.object({
  items: z.array(buildItemSchema),
});

export type BuildItemsOutput = z.infer<typeof buildItemsOutputSchema>;

/**
 * Pass A (build-interactables) — hotspots WITHOUT dare.
 *
 * 2026-05-17 split: DAREs are produced in a separate Pass B (build-dares)
 * and merged onto the interactables in the orchestrator before validation.
 * Pass A emitting `dare` is now a regression — the orchestrator drops any
 * dare fields that slip through. The persisted skeleton (cnt_adventures.
 * skeleton JSONB → interactable.dare) is unaffected; turnEngine reads it
 * inline as before.
 */
export const buildInteractablesOutputSchema = z.object({
  interactables: z.array(interactableBaseSchema),
});

export type BuildInteractablesOutput = z.infer<typeof buildInteractablesOutputSchema>;

/**
 * Pass B (build-dares) — DARE definitions referenced by `interactableId`.
 *
 * The orchestrator's `assembleSkeleton` merges these onto the matching
 * Pass-A interactable. Class-C content (deduction distractors, insult-duel
 * exchanges, sequence-puzzle steps) lives here — isolated from the Pass-A
 * Hotspot generation to reduce LLM schema-drift surface area.
 *
 * Cap mirrors `MINIGAME_CAP_HARD_MAX` in skeletonPostProcessor.ts.
 */
export const dareDefinitionSchema = z.object({
  /** Must match an interactable.id from the Pass-A output. Orphan refs are dropped by applyDaresHelpers. */
  interactableId: z.string().min(1),
  dare: interactableDareSchema,
});

export const buildDaresOutputSchema = z.object({
  dares: z.array(dareDefinitionSchema).max(6),
});

export type DareDefinition = z.infer<typeof dareDefinitionSchema>;
export type BuildDaresOutput = z.infer<typeof buildDaresOutputSchema>;

export const buildSelfOutputSchema = z.object({
  /** Phase-E: required player-self introspection block. */
  playerSelf: playerSelfSchema,
});

export type BuildSelfOutput = z.infer<typeof buildSelfOutputSchema>;

// ============================================================================
// BUILD pass 7 — adventure-build-intro
//
// Produces a 3-block narrative onboarding rendered on first mount. All
// fields are LocaleString carrying exactly one key (the book's language).
// Persisted as skeleton.intro (optional) — soft-fail in the orchestrator
// leaves it absent and the frontend falls back to the legacy render.
// ============================================================================

export const buildIntroOutputSchema = z.object({
  adventureIntro: z.object({
    opening: localeRecord,
    playerStanza: localeRecord,
    situation: localeRecord,
  }),
});

export type BuildIntroOutput = z.infer<typeof buildIntroOutputSchema>;

// ============================================================================
// VALIDATE output — REMOVED.
//
// Solvability + difficulty are now computed in code by
// `src/lib/services/adventure/skeletonValidator.ts`. Kept this comment as a
// signpost; the previous `validateSkeletonOutputSchema` and the
// `adventure-validate-skeleton` LLM use case are gone.
// ============================================================================

// ============================================================================
// EXTRACT output — book → hooks
// ============================================================================

const extractedHookSchema = z.object({
  id: z.string().min(1),
  title: localeRecord,
  pitch: localeRecord,
  summary: localeRecord,
  protagonistEntityId: z.string(),
  mainCharacterEntityIds: z.array(z.string()).default([]),
  keyLocationHints: z.array(z.string()).default([]),
  winConditionDraft: z.string(),
  failConditionHint: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  centralConflict: z.string(),
  adventureGenre: z.enum(['comedy', 'comedy-snark', 'mystery', 'heroic-quest', 'treasure-hunt', 'friendship']),
  themes: z.array(z.string()).default([]),
  /**
   * Natural-size class picked by EXTRACT per hook. Drives deriveTargets()
   * which produces hard build vorgaben (beatCount, minLocations, etc.).
   */
  naturalSize: z.enum(['compact', 'standard']),
  sourceSectionIds: z.array(z.string()).default([]),
  // Phase E — player-character framing drives Pass-3 generation
  playerArchetype: localeRecord,
  internalArcHint: z.string().nullable().optional()
    .transform((v) => v ?? undefined),

  // ---- Maximalkontext-Refactor — required fields ----
  /**
   * Which book character the player INHABITS for this adventure. Usually
   * equals `protagonistEntityId`, but EXTRACT may pick a side character to
   * multiply replay value. Contract: at least 1 hook per book must use
   * the protagonist as playerEntity (enforced by EXTRACT prompt).
   */
  playerEntityId: z.string().min(1),
  /**
   * Plot-relationship to the source book. Read by PLAY-TURN to decide
   * whether NPCs remember book events.
   */
  narrativeFraming: z.enum(['what-if', 'side-quest', 'after-story']),
});

export const extractHooksOutputSchema = z.object({
  isPlayable: z.boolean(),
  // Gemini emits explicit `null` when isPlayable=true (semantically "no reason
  // to reject"). Accept null + transform to undefined so the downstream type
  // stays `string | undefined`.
  reason: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  hooks: z.array(extractedHookSchema).max(3),
});

export type ExtractHooksOutput = z.infer<typeof extractHooksOutputSchema>;

// ============================================================================
// PLAY-TURN — request + LLM output
// ============================================================================

export const verbEnum = z.enum(['LOOK', 'TALK', 'TAKE', 'GIVE', 'USE', 'DARE']);

export const playTurnRequestSchema = z.object({
  verb: verbEnum,
  targetId: z.string().optional(),
  secondaryTargetId: z.string().optional(),
  /**
   * Mini-game result supplied by the frontend when a kind:'minigame' DARE
   * was resolved client-side. Maps to onSuccess/Partial/Fail branches in
   * turnEngine — semantically equivalent to a dice roll level.
   */
  minigameResult: miniGameOutcomeEnum.optional(),
});

export type PlayTurnRequest = z.infer<typeof playTurnRequestSchema>;

// The LLM is restricted to pure narration. State mutations (inventory, NPC
// status, knowledge, location change, beat completion, win/loss) are driven
// exclusively by code + canned skeleton outcomes. Any extra fields the
// provider emits are stripped by Zod's default `.strip()` behaviour.
//
// "Gehe-zu"-pills are computed deterministically in `turnEngine.finalize()`
// from the beat-gate diff (`requiredBeatId`), NOT emitted by the LLM.
// Entity mentions (NPCs / items / interactables / __player_self__) are
// marked inline in `narration` via `[[id|displayText]]` markers.
export const playTurnLLMOutputSchema = z.object({
  narration: z.string(),
});

export type PlayTurnLLMOutput = z.infer<typeof playTurnLLMOutputSchema>;

// ============================================================================
// INTERPRET — REMOVED.
//
// The freetext-input + INTERPRET phase was retired in Phase F.1 (Button-only
// game). The game is now fully button-driven; clicking words inside the
// narration dispatches via the regular /turn route with verb + targetId.
// ============================================================================
