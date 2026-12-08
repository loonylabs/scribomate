/**
 * Whiteboard Agent Pipeline Orchestrator (R42 / lj09)
 *
 * Replaces `BookPipelineRunner` for the Whiteboard Auto-Pilot path. Migrates
 * the multi-phase pipeline (init → story → section-writing) from
 * `sys_jobs_export` (legacy `agent-book-pipeline` jobs) to `sys_jobs_pipeline`
 * with full Pre-Deduction. Each LLM-call inside a phase becomes a
 * `sys_jobs_llm` child of the parent pipeline (via `runAgentLLMCall` →
 * `helpers.spawnLLMJob`), so the `commit_credits` / `refund_credits` flow
 * runs per-call against `sys_jobs_llm` and the parent pipeline's reservation
 * pool is incrementally drawn down.
 *
 * Three modes (via input.options.pipelineMode):
 *   - 'full' (default): init → story (conversation + concept) → section-writing
 *   - 'dialog-only': init + story (conversation only, no concept extraction)
 *   - 'story-only': init + story (concept from existing session, no conversation)
 *                   + section-writing
 *
 * Browser-Close-Resilience: pure-Node.js-Promise worker, identical pattern
 * to the Story-Spark pipeline (lj08). User can close the tab; the worker
 * keeps running until the container restarts. lj01 stuck-job-cron handles
 * orphans after 10 min.
 *
 * Concurrency note (R42 pre-prod audit, 2026-04-30): the phase handlers
 * (`whiteboardStoryPhase`, `whiteboardSectionWritingPhase`) write to
 * `cnt_books.book_data` and `cnt_book_sections` via the Repository helpers
 * (`bookDataRepo.setWhiteboardStoryConfig`, `sectionRepo.createManyWithContent`)
 * with read-merge-write semantics, no transaction / advisory lock. That is
 * acceptable: the Whiteboard UI is locked out by a modal + spinner while the
 * pipeline is running, and the Section-Wizard / Export-Studio cannot be
 * reached until the pipeline reports `done`. There is no realistic path for
 * a parallel user edit to race against this write.
 */

import { z } from 'zod';
import { PipelineJobOrchestrator } from '../PipelineJobOrchestrator';
import { calculateWorstCaseCredits } from '../creditReservation';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { bookPipelineRequestSchema } from '@/lib/api/schemas/agent.schemas';
import { buildAgentConfig } from '@/lib/services/agent/agent.config';
import { initPhase } from '@/lib/services/agent/phases/initPhase';
import { whiteboardStoryPhase } from '@/lib/services/agent/phases/whiteboardStoryPhase';
import { whiteboardSectionWritingPhase } from '@/lib/services/agent/phases/whiteboardSectionWritingPhase';
import { resolveMiraPipelineOptions } from '@/lib/services/agent/profiles/mira.profile';
import { logger } from '@/lib/logging';
import type { AgentPhase, AgentPipelineState } from '@/lib/services/agent/agent.types';
import { BookType, isValidBookType } from '@/shared/config/book-types.config';

type Input = z.infer<typeof bookPipelineRequestSchema>;

/**
 * Pure pre-flight credit estimator for the whiteboard pipeline.
 *
 * Exported so unit tests can verify the invariant
 *   `estimate(input) ≥ Σ calculateWorstCaseCredits(uc, resolveModelForUseCase(uc, input.options))`
 * for every UseCase the executePipeline actually spawns (across all four
 * pipeline modes × override permutations). That property test is the
 * regression guard for the `whiteboard-reservation-drift` bug class.
 *
 * The same helper (`resolveModelForUseCase`) is used at spawn time via
 * `resolveUseCaseOverrides`, so the per-UseCase model resolution is
 * guaranteed identical between estimate and execution.
 */
export async function estimateWhiteboardPipelineCredits(input: Input): Promise<number> {
  // Apply the Spark-Lite profile (if requested) BEFORE reading any options.
  // The same helper runs in executePipeline so the worst-case sum stays in
  // lockstep with what spawnLLMJob actually reserves.
  const opts = resolveMiraPipelineOptions(input.options);
  const mode = opts.pipelineMode ?? 'full';
  const conversationRounds = opts.conversationRounds ?? 4;
  const sectionCount = opts.sectionCount ?? 5;

  const adaptive = await calculateWorstCaseCredits(
    'whiteboard-chat',
    await resolveModelForUseCase('whiteboard-chat', opts),
  );
  const reflection = await calculateWorstCaseCredits(
    'agent-conversation-reflection',
    await resolveModelForUseCase('agent-conversation-reflection', opts),
  );
  const concept = await calculateWorstCaseCredits(
    'generate-whiteboard-story-concept',
    await resolveModelForUseCase('generate-whiteboard-story-concept', opts),
  );
  const section = await calculateWorstCaseCredits(
    'generate-whiteboard-story-section',
    await resolveModelForUseCase('generate-whiteboard-story-section', opts),
  );
  // Adventure-Extract is NOT part of this pipeline anymore — it runs
  // lazily when the user opens the Adventure card in the Export Studio
  // (POST /api/adventure/extract/initiate). Reserving credits here would
  // overstate pre-flight cost for users that never play Adventure Mode.

  let total = 0;
  if (mode !== 'story-only' && mode !== 'sections-only') {
    // Conversation: each round is 1 adaptive + 1 reflection (skip last reflection).
    total += conversationRounds * adaptive + Math.max(0, conversationRounds - 1) * reflection;
  }
  if (mode !== 'dialog-only' && mode !== 'sections-only') {
    total += concept;
  }
  if (mode !== 'dialog-only') {
    total += sectionCount * section;
  }
  // 10% safety buffer (mode-mix variability + early-exit unpredictability).
  // Combined with TOKEN_BUFFER_FACTOR=0.7 in calculateWorstCaseCredits this
  // covers the 95th-percentile response. If a real call still exceeds the
  // pool, `top_up_pipeline_reservation` draws the gap from the user's
  // available_credits and the pipeline keeps running.
  return Math.ceil(total * 1.1);
}

/**
 * Resolve the user-selected book type from the persisted `book_data` JSONB.
 *
 * Single source of truth for the whiteboard pipeline. Replaces the prior
 * hardcoded `'children'` default that silently overwrote the user's choice.
 *
 *   - If `book.bookType` is a valid `BookType` value (DB enum) → return it.
 *   - Otherwise (missing, malformed, or pre-unification legacy value like
 *     `'children'` / `'fairy-tale'`) → fall back to `BookType.ChildrensBook`.
 *
 * Pure function. No DB / IO. Called once per pipeline run by `executePipeline`.
 * Behavior is exhaustively unit-tested in
 * `tests/unit/agent/booktype-symmetry.test.ts`.
 */
export function resolveBookTypeFromBookData(bookData: unknown): BookType {
  const data = (bookData ?? {}) as Record<string, unknown>;
  const bookMeta = (data.book ?? {}) as Record<string, unknown>;
  const raw = bookMeta.bookType;
  return typeof raw === 'string' && isValidBookType(raw)
    ? raw
    : BookType.ChildrensBook;
}

export const whiteboardAgentPipelineOrchestrator = new PipelineJobOrchestrator<Input>({
  // The kind is fixed at construction; the actual pipeline mode (full /
  // dialog-only / story-only / sections-only) lives in input.options.pipelineMode
  // and is read inside executePipeline. We treat 'whiteboard-full' as the
  // umbrella — sub-mode is observable via the input_config JSONB.
  kind: 'whiteboard-full',
  endpoint: '/api/agent/book-pipeline/initiate',
  requestSchema: bookPipelineRequestSchema,

  estimateCredits: estimateWhiteboardPipelineCredits,

  executePipeline: async (pipelineId, input, userId, helpers) => {
    const { bookId, concept } = input;
    // Apply Spark-Lite profile (if requested) so the AgentConfig + the
    // resolveModelForUseCase calls inside the phase handlers see the same
    // overrides that estimateWhiteboardPipelineCredits used.
    const options = resolveMiraPipelineOptions(input.options);

    // Pull language + bookType off the book row up-front so the AgentConfig
    // reflects the user's actual selection on mode-type-selection. The init
    // phase used to overwrite bookType with a hardcoded default — that is
    // gone (Variante B / BookType-Unification).
    const sc = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
    const { data: book } = await sc
      .from('cnt_books')
      .select('book_data')
      .eq('id', bookId)
      .single();
    const bookData = book?.book_data;
    const bookMeta = ((bookData as Record<string, unknown> | null)?.book ?? {}) as Record<string, string>;
    const language: 'de' | 'en' = bookMeta.language === 'de' ? 'de' : 'en';
    const bookType = resolveBookTypeFromBookData(bookData);

    // Build the AgentConfig. Mode is whiteboard-story; phase selection is via
    // pipelineMode (read inside the handlers).
    const config = buildAgentConfig({
      concept,
      language,
      bookType,
      mode: 'whiteboard-story' as const,
      pipelineMode: options.pipelineMode,
      conversationRounds: options.conversationRounds,
      targetReadinessScore: options.targetReadinessScore,
      sectionCount: options.sectionCount,
      sectionDensity: options.sectionDensity,
      targetAgeGroup: bookMeta.targetAgeGroup,
      dialogDensity: options.dialogDensity,
      contentModel: options.contentModel,
      useCaseOverrides: options.useCaseOverrides,
    });

    // Build the agent state with pipelineHelpers injected — phase handlers
    // see this and route every LLM call through `helpers.spawnLLMJob`.
    const state: AgentPipelineState = {
      currentPhase: 'init',
      jobId: pipelineId, // updateAgentSubPhase routes via pipelineHelpers when present
      bookId,
      userId,
      phaseResults: {},
      startedAt: new Date().toISOString(),
      warnings: [],
      pipelineHelpers: helpers,
      pipelineId,
    };

    const mode = options.pipelineMode ?? 'full';
    logger.info('[WhiteboardAgentPipeline] Starting', {
      context: 'WhiteboardAgentPipeline',
      metadata: { pipelineId, userId, bookId, mode, profile: options.profile ?? 'standard' },
    });

    // Phase 1: init (book metadata setup, no LLM call)
    state.currentPhase = 'init';
    await helpers.updatePhase('init', undefined, 1);
    await initPhase(state, config);

    // Phase 2: story (conversation + concept extraction).
    // - 'full': conversation + concept extraction
    // - 'dialog-only': returns after the conversation (no concept extraction)
    // - 'story-only': skips conversation, just extracts concept from existing session
    // - 'sections-only': SKIPPED entirely — caller guarantees concept already
    //   exists in book_data (retry path for pipelines that died after concept).
    if (mode !== 'sections-only') {
      state.currentPhase = 'story';
      await helpers.updatePhase('story', undefined, 5);
      const storyOutput = await whiteboardStoryPhase(state, config);
      state.phaseResults['story'] = {
        phase: 'story' as AgentPhase,
        status: 'success',
        durationMs: 0,
        output: storyOutput,
      };
    }

    // Phase 3: section-writing (skipped for dialog-only).
    // For 'sections-only' the section-writing phase reads the concept from
    // book_data (whiteboardStoryConfig.concept). It throws if no concept is
    // present — guarding against retry-without-concept misuse.
    if (mode !== 'dialog-only') {
      state.currentPhase = 'section-writing';
      await helpers.updatePhase('section-writing', undefined, 50);
      const sectionOutput = await whiteboardSectionWritingPhase(state, config);
      state.phaseResults['section-writing'] = {
        phase: 'section-writing' as AgentPhase,
        status: 'success',
        durationMs: 0,
        output: sectionOutput,
      };
    }

    state.currentPhase = 'done';
    await helpers.updatePhase('done', undefined, 100);

    logger.info('[WhiteboardAgentPipeline] Completed', {
      context: 'WhiteboardAgentPipeline',
      metadata: {
        pipelineId,
        bookId,
        mode,
        phaseResults: Object.keys(state.phaseResults),
      },
    });
  },
});
