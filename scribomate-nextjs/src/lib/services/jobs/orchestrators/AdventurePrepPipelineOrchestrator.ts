/**
 * Adventure Prep Pipeline Orchestrator
 *
 * Lazy 2-phase pipeline that runs when the user opens the Adventure card
 * in the Export Studio. Replaces the former single-LLM-job
 * `/api/adventure/extract/initiate` (deleted).
 *
 * Phases:
 *   load-sections → compress (parallel × N sections) → extract → persist → done
 *
 * Caching:
 *   - `book_data.adventures.compressedSections` is preserved across calls
 *   - Section content is hashed (FNV-1a) — only Section-Rewrites trigger
 *     re-compression. Cache-hits are merged with newly compressed entries.
 *
 * Failure policy:
 *   - Parallel compress: `Promise.allSettled` + threshold "≥1 fail ⇒ Pipeline-Fail".
 *     Adventure quality degrades fast with partial summaries, so we'd rather
 *     refund and retry than persist holes.
 *
 * Credit reservation:
 *   - `estimateAdventurePrepCredits` preloads `sectionCount` from DB and
 *     reserves `N × compressWorst + 1 × extractWorst` upfront. Top-up
 *     mechanism guards drift.
 */

import { z } from 'zod';
import { PipelineJobOrchestrator } from '../PipelineJobOrchestrator';
import { calculateWorstCaseCredits } from '../creditReservation';
import { createJobServiceClient } from '../serviceClient';
import type { PipelineExecutionHelpers, LLMCallResult } from '../types';
import { logger } from '@/lib/logging';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { resolveTemperature } from '@/lib/api/temperature';
import {
  adventurePrepInitiateRequestSchema,
  type AdventurePrepInitiateRequest,
} from '@/lib/api/schemas/adventure.schemas';
import {
  extractSectionContextUseCase,
  type ExtractSectionContextPromptInput,
} from '@/usecases/ai-usecases/adventure/extract-section-context.usecase';
import {
  extractHooksUseCase,
  type ExtractHooksCompressedSection,
  type ExtractHooksCharacter,
} from '@/usecases/ai-usecases/adventure/extract-hooks.usecase';
import { createBookDataRepository } from '@/repositories/book-data.repository';
import {
  loadAdventureContextBundle,
  type AdventureBundleSection,
  type AdventureContextBundle,
} from '@/lib/services/adventure/contextBundle';
import { formatSectionContextForPrompt } from '@/lib/services/adventure/promptBlocks';
import {
  type AdventureSectionContext,
  type AdventureEligibleAgeGroup,
  type BookDataAdventuresField,
} from '@/shared/types/adventure.types';
import type { ExtractHooksOutput } from '@/lib/api/schemas/adventure.schemas';

const LOG_CTX = 'AdventurePrepPipeline';

type Input = z.infer<typeof adventurePrepInitiateRequestSchema>;

/**
 * Worst-case credit reservation = N × compress + 1 × extract.
 *
 * Pre-loads section count from DB. Books with no eligible age-group
 * still get a non-zero estimate (the route's age-gate short-circuits
 * before the pipeline starts, but defense-in-depth keeps the estimate
 * sane if someone calls the pipeline directly).
 *
 * Exported for property-testing — see
 * `tests/unit/jobs/orchestrators/adventure-prep-estimate.test.ts`.
 */
export async function estimateAdventurePrepCredits(
  input: Input,
): Promise<number> {
  const sc = createJobServiceClient();
  const { count } = await sc
    .from('cnt_book_sections')
    .select('*', { count: 'exact', head: true })
    .eq('book_id', input.bookId);

  const sectionCount = count ?? 0;
  const extractCtxWorst = await calculateWorstCaseCredits(
    'adventure-extract-section-context',
    undefined,
  );
  const extractWorst = await calculateWorstCaseCredits(
    'adventure-extract-hooks',
    undefined,
  );

  // Worst case: every section is a context-extract miss + 1 hook extract.
  // Books with zero sections still reserve `extractWorst` so the extract
  // phase has headroom (will return isPlayable=false anyway).
  return sectionCount * extractCtxWorst + extractWorst;
}

export const adventurePrepPipelineOrchestrator =
  new PipelineJobOrchestrator<Input>({
    kind: 'adventure-prep',
    endpoint: '/api/adventure/prep/initiate',
    requestSchema: adventurePrepInitiateRequestSchema,
    estimateCredits: estimateAdventurePrepCredits,

    executePipeline: async (pipelineId, input, userId, helpers) => {
      logger.info('[AdventurePrepPipeline] starting', {
        context: LOG_CTX,
        metadata: { pipelineId, userId, bookId: input.bookId },
      });

      // --------------------------------------------------------------------
      // Phase 1: load-sections — load full context bundle + identify cache
      // --------------------------------------------------------------------
      await helpers.updatePhase('load-sections', undefined, 5);
      const sc = createJobServiceClient();
      const bundle = await loadAdventureContextBundle(input.bookId, sc);

      if (!bundle.targetAgeGroup) {
        throw new Error(
          `Adventure mode not eligible: targetAgeGroup="${bundle.rawAgeGroup ?? 'unknown'}"`,
        );
      }

      // Build cache map: previously stored sectionContexts keyed by id.
      const existingMap = new Map<string, AdventureSectionContext>();
      for (const prev of bundle.adventures?.sectionContexts ?? []) {
        existingMap.set(prev.id, prev);
      }

      // Determine cache-hits vs misses (per section).
      type ExtractTarget = {
        section: AdventureBundleSection;
        cached: AdventureSectionContext | null;
        needsExtract: boolean;
      };
      const extractTargets: ExtractTarget[] = bundle.sections
        .filter((s) => s.content !== null && s.contentHash !== null)
        .map((s) => {
          const ex = existingMap.get(s.id);
          const hashMatches = ex?.sectionHash === s.contentHash;
          return {
            section: s,
            cached: hashMatches ? ex : null,
            needsExtract: !hashMatches,
          };
        });

      const misses = extractTargets.filter((t) => t.needsExtract);

      if (extractTargets.length === 0) {
        logger.warn('[AdventurePrepPipeline] book has no sections with content', {
          context: LOG_CTX,
          metadata: { bookId: input.bookId, sectionCount: bundle.sections.length },
        });
      }

      // --------------------------------------------------------------------
      // Phase 2: extract-section-context (parallel for misses, cache-hits skipped)
      // --------------------------------------------------------------------
      await helpers.updatePhase('extract-section-context', undefined, 10);

      let freshlyExtracted: AdventureSectionContext[] = [];
      if (misses.length > 0) {
        const settled = await Promise.allSettled(
          misses.map((t) =>
            spawnExtractSectionContext(
              helpers,
              t.section,
              bundle.bookLanguage,
              bundle.bookTitle,
              bundle.targetAgeGroup!,
            ),
          ),
        );
        const fails = settled.filter(
          (s): s is PromiseRejectedResult => s.status === 'rejected',
        );
        if (fails.length > 0) {
          const firstReason =
            fails[0].reason instanceof Error
              ? fails[0].reason.message
              : String(fails[0].reason);
          throw new Error(
            `Adventure extract-section-context failed for ${fails.length}/${misses.length} sections: ${firstReason}`,
          );
        }
        freshlyExtracted = settled
          .filter(
            (s): s is PromiseFulfilledResult<AdventureSectionContext> =>
              s.status === 'fulfilled',
          )
          .map((s) => s.value);
      }

      // Merge: cached hits + fresh results (ordered by section_order via extractTargets).
      const merged: AdventureSectionContext[] = extractTargets.map((t) => {
        const fresh = freshlyExtracted.find((c) => c.id === t.section.id);
        if (fresh) return fresh;
        if (t.cached) return t.cached;
        throw new Error(
          `Internal: extractTarget for section ${t.section.id} has neither fresh nor cached entry`,
        );
      });

      // --------------------------------------------------------------------
      // Phase 3: persist sectionContexts (intermediate write so a crash
      // after extract but before hook extract preserves the work)
      // --------------------------------------------------------------------
      const repo = createBookDataRepository(sc);
      await repo.setAdventuresSectionContexts(input.bookId, merged);

      // --------------------------------------------------------------------
      // Phase 4: extract-hooks — single LLM call with maximalkontext
      // --------------------------------------------------------------------
      await helpers.updatePhase('extract-hooks', undefined, 70);
      const extractResult = await spawnExtractHooks(
        helpers,
        bundle,
        merged,
        bundle.targetAgeGroup,
      );

      // --------------------------------------------------------------------
      // Phase 5: persist hooks + isPlayable + extractedAt
      // --------------------------------------------------------------------
      await helpers.updatePhase('persist', undefined, 95);
      const adventuresField: BookDataAdventuresField = {
        isPlayable: extractResult.isPlayable,
        hooks: extractResult.hooks as BookDataAdventuresField['hooks'],
        extractedAt: new Date().toISOString(),
        sectionContexts: merged,
      };
      await repo.setAdventuresMeta(
        input.bookId,
        adventuresField as unknown as Record<string, unknown>,
      );

      await helpers.updatePhase('done', undefined, 100);

      logger.info('[AdventurePrepPipeline] completed', {
        context: LOG_CTX,
        metadata: {
          pipelineId,
          bookId: input.bookId,
          sectionsExtracted: misses.length,
          sectionsCached: extractTargets.length - misses.length,
          hookCount: extractResult.hooks.length,
          isPlayable: extractResult.isPlayable,
        },
      });
    },
  });

// ============================================================================
// Spawn helpers
// ============================================================================

/**
 * Spawn one extract-section-context child-LLM-job. Returns the persisted
 * AdventureSectionContext on success — structured mining output ready
 * for downstream pipeline consumption.
 */
async function spawnExtractSectionContext(
  helpers: PipelineExecutionHelpers,
  section: AdventureBundleSection,
  bookLanguage: 'de' | 'en',
  bookTitle: string | null,
  targetAgeGroup: AdventureEligibleAgeGroup,
): Promise<AdventureSectionContext> {
  if (section.content === null || section.contentHash === null) {
    throw new Error(
      `spawnExtractSectionContext: section ${section.id} has no content`,
    );
  }

  const model = await resolveModelForUseCase(
    'adventure-extract-section-context',
    undefined,
  );

  type ExtractCtxChildInput = {
    sectionId: string;
    sectionOrder: number;
    sectionName: string | null;
    sectionContent: string;
    bookTitle: string | null;
    bookLanguage: 'de' | 'en';
    targetAgeGroup: AdventureEligibleAgeGroup;
  };

  const childInput: ExtractCtxChildInput = {
    sectionId: section.id,
    sectionOrder: section.sectionOrder,
    sectionName: section.name,
    sectionContent: section.content,
    bookTitle,
    bookLanguage,
    targetAgeGroup,
  };

  type ExtractCtxResult = {
    parsed: AdventureSectionContext;
  };

  const result = await helpers.spawnLLMJob<ExtractCtxChildInput, ExtractCtxResult>(
    {
      useCase: 'adventure-extract-section-context',
      module: 'Adventure',
      action: 'Adventure Section Context Extract',
      endpoint: '/api/adventure/prep/initiate:extract-section-context',
      requestSchema: z.object({
        sectionId: z.string(),
        sectionOrder: z.number(),
        sectionName: z.string().nullable(),
        sectionContent: z.string(),
        bookTitle: z.string().nullable(),
        bookLanguage: z.enum(['de', 'en']),
        targetAgeGroup: z.enum(['7-8', '9-11', '12-13']),
      }),

      executeLLMCall: async (
        ci: ExtractCtxChildInput,
      ): Promise<LLMCallResult<ExtractCtxResult>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'balanced');

        const useCaseResult = await extractSectionContextUseCase.execute({
          prompt: {
            sectionName: ci.sectionName,
            sectionOrder: ci.sectionOrder,
            sectionContent: ci.sectionContent,
            bookTitle: ci.bookTitle,
            targetAgeGroup: ci.targetAgeGroup,
          } satisfies ExtractSectionContextPromptInput,
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: ci.bookLanguage,
        });

        const r = useCaseResult as typeof useCaseResult & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
        };

        const ctxFromLLM = useCaseResult.parsed;

        return {
          data: {
            parsed: {
              id: ci.sectionId,
              name: ci.sectionName ?? undefined,
              sectionOrder: ci.sectionOrder,
              extractedAt: new Date().toISOString(),
              sectionHash: section.contentHash!,
              plotProgression: ctxFromLLM.plotProgression,
              innerMotivation: ctxFromLLM.innerMotivation,
              startMood: ctxFromLLM.startMood,
              endMood: ctxFromLLM.endMood,
              moodTransitionTrigger: ctxFromLLM.moodTransitionTrigger,
              characters: ctxFromLLM.characters,
              locations: ctxFromLLM.locations,
              items: ctxFromLLM.items,
              diceMomentSeeds: ctxFromLLM.diceMomentSeeds,
              combatPotential: ctxFromLLM.combatPotential,
              knowledgeFacts: ctxFromLLM.knowledgeFacts,
              themes: ctxFromLLM.themes,
              emotionalTurningPoint: ctxFromLLM.emotionalTurningPoint,
              setsUpForNext: ctxFromLLM.setsUpForNext,
              paysBackFromPrevious: ctxFromLLM.paysBackFromPrevious,
            },
          },
          model: useCaseResult.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: useCaseResult.inputTokens ?? 0,
          outputTokens: useCaseResult.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: useCaseResult.costDollars ?? 0,
        };
      },

      domainPersistence: async (callResult) => callResult.data,
    },
    childInput,
  );

  return result.parsed;
}

/**
 * Spawn the extract-hooks child with maximalkontext (section-contexts +
 * full personas + concept block).
 */
async function spawnExtractHooks(
  helpers: PipelineExecutionHelpers,
  bundle: AdventureContextBundle,
  sectionContexts: AdventureSectionContext[],
  targetAgeGroup: AdventureEligibleAgeGroup,
): Promise<ExtractHooksOutput> {
  const model = await resolveModelForUseCase(
    'adventure-extract-hooks',
    undefined,
  );

  type ExtractChildInput = { bookId: string };

  return helpers.spawnLLMJob<ExtractChildInput, ExtractHooksOutput>(
    {
      useCase: 'adventure-extract-hooks',
      module: 'Adventure',
      action: 'Adventure Hooks Extract',
      endpoint: '/api/adventure/prep/initiate:extract',
      requestSchema: z.object({ bookId: z.string().uuid() }),

      executeLLMCall: async (): Promise<LLMCallResult<ExtractHooksOutput>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'balanced');

        // Convert structured AdventureSectionContext into the
        // ExtractHooks-compatible `compressedSections` shape (string-based
        // summary). Each section's structured fields are flattened into a
        // dense mining block via formatSectionContextForPrompt.
        const compressedForPrompt: ExtractHooksCompressedSection[] = sectionContexts.map(
          (ctx) => ({
            id: ctx.id,
            name: ctx.name ?? null,
            sectionOrder: ctx.sectionOrder,
            summary: formatSectionContextForPrompt(ctx, bundle.bookLanguage),
          }),
        );

        const charactersForPrompt: ExtractHooksCharacter[] = bundle.characters.map(
          (c) => ({
            id: c.entityId ?? c.name,
            name: c.name,
            role: c.role ?? undefined,
            species: c.species ?? undefined,
            age: c.age ?? undefined,
            gender: c.gender ?? undefined,
            isProtagonist: c.isProtagonist ?? undefined,
            traits: c.traits ?? undefined,
            speakingStyle: c.speakingStyle ?? undefined,
            description: c.description ?? undefined,
          }),
        );

        const result = await extractHooksUseCase.execute({
          prompt: {
            storyTitle: bundle.bookTitle ?? 'Untitled',
            characters: charactersForPrompt,
            sectionIds: bundle.sections.map((s) => s.id),
            targetAgeGroup,
            compressedSections: compressedForPrompt,
            concept: bundle.concept,
            sparkSeed: bundle.sparkSeed,
          },
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: bundle.bookLanguage,
        });

        const r = result as typeof result & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
        };

        return {
          data: result.parsed,
          model: result.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: result.inputTokens ?? 0,
          outputTokens: result.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: result.costDollars ?? 0,
        };
      },

      domainPersistence: async (result) => result.data,
    },
    { bookId: bundle.bookId },
  );
}
