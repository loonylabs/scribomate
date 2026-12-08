/**
 * Mira Profile — Mira Cards' execution overlay on the Whiteboard pipeline.
 *
 * Mira Cards reuses the Whiteboard-Full-Story pipeline (kind 'whiteboard-full')
 * but with a lighter, faster execution profile. The intent: 30-90s of user
 * input → 2-3 min until the generated book + TTS is ready, vs. Whiteboard's
 * standard 5-10 min budget.
 *
 * Profile knobs:
 *   - Brainstorming pins flash-lite / superBudget (cheap + fast; intermediate output)
 *   - Concept + Sections use the allround tier default (Kimi K2.5) — no model pin
 *   - reasoningEffort = 'none' across all stages
 *   - conversationRounds = 8 default (cheap on flash-lite, richer concept)
 *   - sectionDensity 'compact' (vs. default 'standard')
 *
 * Both estimateCredits and executePipeline must apply the same overrides —
 * otherwise the reservation drifts from the runtime worst-case and the
 * pipeline crashes mid-run (see docs/architecture/credit-reservation-flow.md).
 *
 * History: forked from a Story-Spark profile (commit 1b751feca renamed it).
 */

import type { z } from 'zod';
import type { bookPipelineRequestSchema } from '@/lib/api/schemas/agent.schemas';

type BookPipelineOptions = NonNullable<
  z.infer<typeof bookPipelineRequestSchema>['options']
>;
type UseCaseOverrideMap = NonNullable<BookPipelineOptions['useCaseOverrides']>;

/**
 * The four story-pipeline UseCases that the Mira profile overrides.
 * Keep in lockstep with WhiteboardAgentPipelineOrchestrator / phase handlers.
 */
const MIRA_USECASE_OVERRIDES: UseCaseOverrideMap = {
  'whiteboard-chat': {
    model: 'gemini-3.1-flash-lite',
    reasoningEffort: 'none',
  },
  'agent-conversation-reflection': {
    model: 'gemini-3.1-flash-lite',
    reasoningEffort: 'none',
  },
  // Concept + Sections (user-visible output): NO model pin — resolve to the
  // UseCase's default tier (allround → Kimi K2.5). Keeping this tier-based means
  // a future allround swap needs no profile change (models are resolved from
  // the DB tier, never named in code).
  'generate-whiteboard-story-concept': {
    reasoningEffort: 'none',
  },
  'generate-whiteboard-story-section': {
    reasoningEffort: 'none',
  },
};

/**
 * Default Mira-profile option values. Applied only when the caller does not
 * specify the option explicitly.
 *
 * conversationRounds = 8: Mira trades raw runtime for a richer brainstorm
 * before the concept + sections phase. The brainstorm rounds run on
 * flash-lite (cheap, sub-second per round), so the additional rounds cost
 * very little but produce a much fuller concept.
 *
 * sectionCount = 5: ultimate fallback. Mira routes derive an age-appropriate
 * count via `sectionCountForAgeGroup(ageToTargetGroup(age))` and pass it
 * explicitly — that's the standard path. This default only matters if a
 * caller forgets to provide one (defensive).
 *
 * dialogDensity = 40: matches the Whiteboard modal default. Without it the
 * concept- and section-prompts drop the dialog guidance line entirely (the
 * template guards `typeof === 'number'` so there's no "undefined" leak, but
 * the LLM also gets no target). Pinning 40% gives Mira the same narrative
 * balance as the modal flow at default settings.
 *
 * `targetAgeGroup` is intentionally NOT a Mira-profile option (single source
 * of truth is `book_data.book.targetAgeGroup`, locked by
 * `tests/unit/whiteboard/targetAgeGroup-consolidation.test.ts`). Age-derived
 * values must be resolved by the caller before invoking the profile.
 */
const MIRA_OPTION_DEFAULTS = {
  conversationRounds: 8,
  sectionCount: 5,
  sectionDensity: 'compact' as const,
  dialogDensity: 40,
};

/**
 * Apply the Mira profile on top of caller-provided options.
 *
 * Merge order (later wins):
 *   1. Mira defaults (conversationRounds, sectionCount, sectionDensity,
 *      dialogDensity)
 *   2. Caller's explicit option values (only if set)
 *
 * For `useCaseOverrides`:
 *   1. Mira per-UseCase pins (model + reasoningEffort)
 *   2. Caller-provided per-UseCase overrides — caller wins per-key
 *
 * This deterministic merge ensures `estimateCredits` and `executePipeline`
 * compute against the same effective options.
 */
export function applyMiraProfile(
  options: BookPipelineOptions | undefined
): BookPipelineOptions {
  const opts: BookPipelineOptions = options ?? {};

  const mergedUseCaseOverrides: UseCaseOverrideMap = {
    ...MIRA_USECASE_OVERRIDES,
    ...(opts.useCaseOverrides ?? {}),
  };

  return {
    ...MIRA_OPTION_DEFAULTS,
    ...opts,
    profile: 'mira',
    useCaseOverrides: mergedUseCaseOverrides,
  };
}

/**
 * Convenience guard — apply the profile only when requested.
 * Use this from estimateCredits + executePipeline as the single entry point so
 * the same options object flows through both code paths.
 */
export function resolveMiraPipelineOptions(
  options: BookPipelineOptions | undefined
): BookPipelineOptions {
  if (options?.profile === 'mira') {
    return applyMiraProfile(options);
  }
  return options ?? {};
}
