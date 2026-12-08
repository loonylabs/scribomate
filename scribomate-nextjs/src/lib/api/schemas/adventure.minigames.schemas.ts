/**
 * Adventure Mini-Games — Zod Schemas
 *
 * Mirrors the TS types in `src/shared/types/adventure.minigames.types.ts`.
 * Discriminated union by `kind` for all games + RecoveryConfig +
 * MiniGameResult.
 *
 * IMPORTANT: Import DIRECTLY from this file in tests, never via the `@/lib/api`
 * barrel (enforced by an ESLint rule in `eslint.config.mjs`).
 */

import { z } from 'zod';

// ============================================================================
// Local helpers — kept self-contained on purpose. Importing dareDifficultyEnum
// or localeRecord from `./adventure.schemas` creates a circular import
// (adventure.schemas re-exports miniGameConfigSchema from THIS file). At
// module-init time the cycle leaves `dareDifficultyEnum` undefined when
// referenced inside the z.discriminatedUnion below, producing a runtime
// `Cannot read properties of undefined (reading '_zod')` on first parse.
// Re-defining here breaks the cycle.
// ============================================================================

const dareDifficultyEnum = z.enum(['easy', 'medium', 'hard']);

/**
 * LLM-side difficulty slot: optional with default. The LLM is no longer asked
 * to emit `difficulty` — `buildActionsHelpers.apply*Difficulty` overrides it
 * post-parse based on the code-side `difficultyResolver` curve. The default
 * value here is a parse-time placeholder; it gets replaced before the skeleton
 * is assembled.
 */
const llmDifficultyField = dareDifficultyEnum.optional().default('medium');

const localeRecord = z
  .object({
    de: z.string().optional(),
    en: z.string().optional(),
  })
  .refine((r) => r.de !== undefined || r.en !== undefined, {
    message: 'translations record must have at least one locale (de or en)',
  });

// ============================================================================
// MiniGameKind enum
// ============================================================================

export const miniGameKindEnum = z.enum([
  // Wave 1
  'simon-says',
  'pendulum-strike',
  'number-cracker',
  'wire-fix',
  'deduction',
  // Wave 2
  'frequency-scan',
  'button-mash',
  // Wave 3
  'insult-duel',
  'voodoo-recipe',
  // Welle 2a — Class A
  'imperius-resist',
  'sword-parry',
  'lockbox-dial',
  'valve-pressure',
  'rune-trace',
  'stealth-step',
  'pipe-routing',
  'crank-pump',
  // Welle 2a — Class B
  'circuit-switches',
  'wordle-cipher',
  'whisper-listen',
  // Welle 2a — Class C
  'spell-duel',
  'swipe-judgement',
  'sequence-puzzle',
  'liar-detector',
  'reigns-decision',
  'mind-meld',
  'code-wheel',
  'stress-meter',
  'contradiction-spotter',
]);

// ============================================================================
// Class A (Pure Code Random — only kind + difficulty + optional hook)
// ============================================================================

const pendulumStrikeConfigSchema = z.object({
  kind: z.literal('pendulum-strike'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const buttonMashConfigSchema = z.object({
  kind: z.literal('button-mash'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const imperiusResistConfigSchema = z.object({
  kind: z.literal('imperius-resist'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const swordParryConfigSchema = z.object({
  kind: z.literal('sword-parry'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const lockboxDialConfigSchema = z.object({
  kind: z.literal('lockbox-dial'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const valvePressureConfigSchema = z.object({
  kind: z.literal('valve-pressure'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const runeTraceConfigSchema = z.object({
  kind: z.literal('rune-trace'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const stealthStepConfigSchema = z.object({
  kind: z.literal('stealth-step'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const pipeRoutingConfigSchema = z.object({
  kind: z.literal('pipe-routing'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const crankPumpConfigSchema = z.object({
  kind: z.literal('crank-pump'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

// ============================================================================
// Class B (Code Random + optional narrativeHook)
// ============================================================================

const simonSaysConfigSchema = z.object({
  kind: z.literal('simon-says'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const numberCrackerConfigSchema = z.object({
  kind: z.literal('number-cracker'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const wireFixConfigSchema = z.object({
  kind: z.literal('wire-fix'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const frequencyScanConfigSchema = z.object({
  kind: z.literal('frequency-scan'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const circuitSwitchesConfigSchema = z.object({
  kind: z.literal('circuit-switches'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const wordleCipherConfigSchema = z.object({
  kind: z.literal('wordle-cipher'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

const whisperListenConfigSchema = z.object({
  kind: z.literal('whisper-listen'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
});

// ============================================================================
// Class C (LLM Content)
// ============================================================================

const deductionConfigSchema = z.object({
  kind: z.literal('deduction'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  correctFactId: z.string().min(1),
  distractorTexts: z.tuple([localeRecord, localeRecord]),
});

const insultDuelConfigSchema = z.object({
  kind: z.literal('insult-duel'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  exchanges: z
    .array(
      z.object({
        insult: localeRecord,
        correctCounter: localeRecord,
        distractors: z.tuple([localeRecord, localeRecord, localeRecord]),
      }),
    )
    .min(3)
    .max(7),
});

const voodooRecipeConfigSchema = z.object({
  kind: z.literal('voodoo-recipe'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  recipeDescription: localeRecord,
  correctItemIds: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]),
});

const spellDuelConfigSchema = z.object({
  kind: z.literal('spell-duel'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  exchanges: z
    .array(
      z.object({
        attack: localeRecord,
        correctCounter: localeRecord,
        distractors: z.tuple([localeRecord, localeRecord, localeRecord]),
      }),
    )
    .min(3)
    .max(7),
});

const swipeJudgementConfigSchema = z.object({
  kind: z.literal('swipe-judgement'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  rulePrompt: localeRecord,
  statements: z
    .array(
      z.object({
        text: localeRecord,
        matchesRule: z.boolean(),
      }),
    )
    .min(6)
    .max(10),
});

const sequencePuzzleConfigSchema = z.object({
  kind: z.literal('sequence-puzzle'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  prompt: localeRecord,
  steps: z
    .array(
      z.object({
        id: z.string().min(1),
        text: localeRecord,
      }),
    )
    .min(4)
    .max(6),
});

const liarDetectorConfigSchema = z.object({
  kind: z.literal('liar-detector'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  prompt: localeRecord,
  npcs: z.tuple([
    z.object({ name: localeRecord, statement: localeRecord, isLiar: z.boolean() }),
    z.object({ name: localeRecord, statement: localeRecord, isLiar: z.boolean() }),
    z.object({ name: localeRecord, statement: localeRecord, isLiar: z.boolean() }),
    z.object({ name: localeRecord, statement: localeRecord, isLiar: z.boolean() }),
  ]),
});

const reignsDecisionConfigSchema = z.object({
  kind: z.literal('reigns-decision'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  decisions: z
    .array(
      z.object({
        question: localeRecord,
        leftChoice: localeRecord,
        rightChoice: localeRecord,
        correctSide: z.enum(['left', 'right']),
        outcomeText: localeRecord,
      }),
    )
    .min(3)
    .max(5),
});

const mindMeldConfigSchema = z.object({
  kind: z.literal('mind-meld'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  prompt: localeRecord,
  hints: z.tuple([localeRecord, localeRecord, localeRecord]),
  candidates: z.tuple([localeRecord, localeRecord, localeRecord, localeRecord]),
  correctIndex: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
});

const codeWheelConfigSchema = z.object({
  kind: z.literal('code-wheel'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  hintLyric: localeRecord,
  rings: z.tuple([
    z.object({ symbols: z.array(localeRecord).min(4).max(12), correctIndex: z.number().int().nonnegative() }),
    z.object({ symbols: z.array(localeRecord).min(4).max(12), correctIndex: z.number().int().nonnegative() }),
    z.object({ symbols: z.array(localeRecord).min(4).max(12), correctIndex: z.number().int().nonnegative() }),
  ]),
});

const stressMeterConfigSchema = z.object({
  kind: z.literal('stress-meter'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  npcName: localeRecord,
  sentences: z.array(localeRecord).min(5).max(10),
  liarIndices: z.array(z.number().int().nonnegative()).min(2).max(4),
});

const contradictionSpotterConfigSchema = z.object({
  kind: z.literal('contradiction-spotter'),
  difficulty: llmDifficultyField,
  narrativeHook: localeRecord.optional(),
  npcClaim: localeRecord,
  contradictingFactId: z.string().min(1),
  distractorFactIds: z.array(z.string().min(1)).min(2).max(4),
});

// ============================================================================
// MiniGameConfig — Discriminated Union of all games
// ============================================================================

export const miniGameConfigSchema = z.discriminatedUnion('kind', [
  // Class A
  pendulumStrikeConfigSchema,
  buttonMashConfigSchema,
  imperiusResistConfigSchema,
  swordParryConfigSchema,
  lockboxDialConfigSchema,
  valvePressureConfigSchema,
  runeTraceConfigSchema,
  stealthStepConfigSchema,
  pipeRoutingConfigSchema,
  crankPumpConfigSchema,
  // Class B
  simonSaysConfigSchema,
  numberCrackerConfigSchema,
  wireFixConfigSchema,
  frequencyScanConfigSchema,
  circuitSwitchesConfigSchema,
  wordleCipherConfigSchema,
  whisperListenConfigSchema,
  // Class C
  deductionConfigSchema,
  insultDuelConfigSchema,
  voodooRecipeConfigSchema,
  spellDuelConfigSchema,
  swipeJudgementConfigSchema,
  sequencePuzzleConfigSchema,
  liarDetectorConfigSchema,
  reignsDecisionConfigSchema,
  mindMeldConfigSchema,
  codeWheelConfigSchema,
  stressMeterConfigSchema,
  contradictionSpotterConfigSchema,
]);

// ============================================================================
// MiniGameResult — engine output, matches RollLevel triple
// ============================================================================

export const miniGameOutcomeEnum = z.enum(['success', 'partial', 'fail']);

export const miniGameResultSchema = z.object({
  outcome: miniGameOutcomeEnum,
  metadata: z
    .object({
      timeUsedMs: z.number().int().nonnegative().optional(),
      streakAchieved: z.number().int().nonnegative().optional(),
      triesUsed: z.number().int().nonnegative().optional(),
      correctInputs: z.number().int().nonnegative().optional(),
      totalInputs: z.number().int().nonnegative().optional(),
    })
    .optional(),
});

// ============================================================================
// RecoveryConfig — for kind:'dice' DAREs only (max 1 per adventure).
// References BeatCompletionTrigger lazily because the schema lives in
// adventure.schemas.ts and importing it here would create a cycle.
// We accept `unknown` for augmentedCompletion and rely on the upstream
// schema (which composes this one) to refine the type.
// ============================================================================

export const recoveryConfigSchema = z.object({
  // V1 contract: build-LLM should place 2-4 ids for the dramatic moment.
  // skeletonPostProcessor synthetic dares (lore-marker, npc-trigger) emit an
  // empty array — these are functional no-recovery dice-DAREs; legal here.
  activatesInteractableIds: z.array(z.string().min(1)).max(4),
  augmentedCompletion: z.unknown().optional(),
});

// ============================================================================
// Types (inferred for downstream usage)
// ============================================================================

export type MiniGameConfigShape = z.infer<typeof miniGameConfigSchema>;
export type MiniGameResultShape = z.infer<typeof miniGameResultSchema>;
export type RecoveryConfigShape = z.infer<typeof recoveryConfigSchema>;
