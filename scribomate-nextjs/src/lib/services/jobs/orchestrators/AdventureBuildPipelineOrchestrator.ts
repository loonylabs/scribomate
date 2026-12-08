/**
 * Adventure Build Pipeline Orchestrator
 *
 * 6-pass + validate + intro pipeline that produces a full AdventureSkeleton
 * for a chosen hook on a finished book.
 *
 * Flow:
 *   1. Pre-flight: load book + hook + existing characters + section excerpts
 *   2. Create cnt_adventures row in 'building' state (linked to this pipeline)
 *   3. Pass 1: build-beats          → BuildBeatsOutput
 *   4. Pass 2a: build-cast          → BuildCastOutput (NPCs only)
 *   5. Pass 2b: build-map           → BuildMapOutput (locations + npcPlacements)
 *   6. Pass 3a: build-items         → BuildItemsOutput (items only)
 *   7. Pass 3b: build-interactables → BuildInteractablesOutput (consumes items)
 *   8. Pass 3c: build-self          → BuildSelfOutput (consumes items + facts)
 *   9. Assemble + post-process + validate (code-only)
 *      - if !solvable: regenerate from the deepest required phase
 *   10. Pass 7: build-intro         → BuildIntroOutput (consumes assembled skeleton)
 *      - SOFT-FAIL: pass failure does NOT abort the build; skeleton stays
 *        without `intro` and the frontend falls back to legacy render.
 *   11. On success: persist skeleton + flip to 'ready'
 *   12. On terminal failure: flip to 'failed' + record build_error
 *
 * The original `build-actions` pass got too unwieldy: 30+ entities under
 * 12 hard constraints in one LLM call. Each engine extension increased the
 * monster-prompt and degraded existing-constraint adherence. The split into
 * items/interactables/self mirrors a single-responsibility-per-phase design
 * — each prompt is smaller, each pass has fewer constraints, and additions
 * land in exactly one phase instead of bloating everything.
 */
import { z } from 'zod';
import { PipelineJobOrchestrator } from '../PipelineJobOrchestrator';
import { calculateWorstCaseCredits } from '../creditReservation';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { resolveTemperature } from '@/lib/api/temperature';
import { logger } from '@/lib/logging';
import { createJobServiceClient } from '../serviceClient';
import type { PipelineExecutionHelpers, LLMCallResult } from '../types';
import {
  adventureBuildInitiateRequestSchema,
  type AdventureBuildInitiateRequest,
  type BuildBeatsOutput,
  type BuildCastOutput,
  type BuildMapOutput,
  type BuildWorldOutput,
  type BuildItemsOutput,
  type BuildInteractablesOutput,
  type BuildDaresOutput,
  type BuildSelfOutput,
  type BuildIntroOutput,
} from '@/lib/api/schemas/adventure.schemas';
import {
  buildBeatsUseCase,
  type BuildBeatsRequest,
} from '@/usecases/ai-usecases/adventure/build-beats.usecase';
import {
  buildCastUseCase,
  type BuildCastRequest,
} from '@/usecases/ai-usecases/adventure/build-cast.usecase';
import {
  buildMapUseCase,
  type BuildMapRequest,
} from '@/usecases/ai-usecases/adventure/build-map.usecase';
import {
  buildItemsUseCase,
  type BuildItemsRequest,
} from '@/usecases/ai-usecases/adventure/build-items.usecase';
import {
  buildInteractablesUseCase,
  type BuildInteractablesRequest,
} from '@/usecases/ai-usecases/adventure/build-interactables.usecase';
import {
  buildDaresUseCase,
  type BuildDaresRequest,
} from '@/usecases/ai-usecases/adventure/build-dares.usecase';
import {
  buildSelfUseCase,
  type BuildSelfRequest,
} from '@/usecases/ai-usecases/adventure/build-self.usecase';
import {
  buildIntroUseCase,
  type BuildIntroRequest,
} from '@/usecases/ai-usecases/adventure/build-intro.usecase';
import {
  reconcileItemLocations,
  enforcePickupableForRequiredItems,
  dropItemsWithNpcNameCollision,
  dropInteractablesReferencingUnknownItems,
  dropSelfUseCombosWithUnknownKeys,
  reconcileMapNpcPlacements,
  applyDaresHelpers,
  downgradeChainHotspotsWithoutActions,
  mergeDaresOntoInteractables,
  applyBeatsDifficulty,
  applyDaresDifficulty,
  applySelfDifficulty,
} from '@/lib/services/adventure/buildActionsHelpers';
import { BookType, isValidBookType } from '@/shared/config/book-types.config';
import {
  validateSkeleton,
  deepestPhaseToRetry,
  type SkeletonValidatorResult,
} from '@/lib/services/adventure/skeletonValidator';
import { postProcessSkeleton } from '@/lib/services/adventure/skeletonPostProcessor';
import { computeFullWalkthrough } from '@/lib/services/adventure/walkthroughEngine';
import {
  createPendingAdventure,
  setAdventureSkeleton,
  setAdventureBuildFailed,
  updateAdventureBuildStatus,
} from '@/repositories/adventure.repository';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';
import {
  loadAdventureContextBundle,
  type AdventureContextBundle,
} from '@/lib/services/adventure/contextBundle';
import {
  formatBookLoreContext,
  formatSectionContextForPrompt,
} from '@/lib/services/adventure/promptBlocks';
import type {
  AdventureSkeleton,
  AdventureBeat,
  AdventureBookLore,
  AdventureBookLoreCharacter,
  AdventureBookLoreSection,
  AdventureSectionContext,
  AdventureNPC,
  AdventureLocation,
  AdventureItem,
  Interactable,
  BookDataAdventuresField,
  AdventureHook,
  AdventureEligibleAgeGroup,
} from '@/shared/types/adventure.types';
import { deriveTargets, type BuildTargets } from '@/lib/services/adventure/sizing';

const LOG_CTX = 'AdventureBuildPipeline';

const USE_CASES = {
  beats: 'adventure-build-beats',
  cast: 'adventure-build-cast',
  map: 'adventure-build-map',
  items: 'adventure-build-items',
  interactables: 'adventure-build-interactables',
  dares: 'adventure-build-dares',
  self: 'adventure-build-self',
  intro: 'adventure-build-intro',
} as const;

/**
 * Retry budget after a code-validator deadlock. Set to 1 because — post the
 * 2026-05-14 split + prompt-tuning round — the remaining failure modes are
 * mostly stochastic 1-off misses (LLM produced 4 useCombinations vs. the
 * floor of 5, forgot exactly one easter-egg action, etc.) that a single
 * re-roll has good odds of fixing. Structural bugs (transitive item
 * placement, per-location quota bias, beat-depth bypass, item/NPC collision)
 * are now closed by code/prompt fixes + the items/interactables/self split,
 * so the one retry is no longer chasing unwinnable cases.
 *
 * Worst-case cost: 2 × (beats + cast + map + items + interactables + self) —
 * covered by estimateAdventureBuildCredits below.
 */
const MAX_VALIDATE_RETRIES = 1;

type Input = z.infer<typeof adventureBuildInitiateRequestSchema>;

/**
 * Compute the worst-case credit reservation for the AdventureBuild pipeline.
 *
 * Sums the 6 child LLM passes plus retry-headroom: when validate returns
 * !solvable, the pipeline can re-run anything from the deepestPhaseToRetry
 * verdict forward, up to MAX_VALIDATE_RETRIES additional times. Worst case
 * is when the deadlock is rooted in beats — every downstream pass re-runs.
 *
 * Exported for property-testing — see
 * `tests/unit/jobs/orchestrators/adventure-build-estimate.test.ts`.
 */
export async function estimateAdventureBuildCredits(): Promise<number> {
  const beats = await calculateWorstCaseCredits(USE_CASES.beats, undefined);
  const cast = await calculateWorstCaseCredits(USE_CASES.cast, undefined);
  const map = await calculateWorstCaseCredits(USE_CASES.map, undefined);
  const items = await calculateWorstCaseCredits(USE_CASES.items, undefined);
  const interactables = await calculateWorstCaseCredits(USE_CASES.interactables, undefined);
  const dares = await calculateWorstCaseCredits(USE_CASES.dares, undefined);
  const self = await calculateWorstCaseCredits(USE_CASES.self, undefined);
  const intro = await calculateWorstCaseCredits(USE_CASES.intro, undefined);
  // Validation runs in code (free + deterministic). Each retry can potentially
  // re-roll all seven structural passes when the deadlock is rooted in beats
  // or earlier (see deepestPhaseToRetry in skeletonValidator.ts). Worst case
  // covers (1 + MAX_RETRIES) × (beats + cast + map + items + interactables +
  // dares + self). 2026-05-17 split: DAREs separated from interactables into
  // their own pass; total budget allocation roughly preserves the legacy
  // sum (interactables shrunk from 32768 to 24576, dares added at 8192).
  //
  // build-intro (Pass 7) runs ONCE after the validation loop succeeds — it
  // doesn't depend on the structural passes and its output isn't validated,
  // so it's added once at the end. Soft-fail in the orchestrator means a
  // failing intro doesn't burn additional retries.
  const onePassCost = beats + cast + map + items + interactables + dares + self;
  return onePassCost * (1 + MAX_VALIDATE_RETRIES) + intro;
}

export const adventureBuildPipelineOrchestrator =
  new PipelineJobOrchestrator<Input>({
    kind: 'adventure-build',
    endpoint: '/api/adventure/build/initiate',
    requestSchema: adventureBuildInitiateRequestSchema,

    estimateCredits: estimateAdventureBuildCredits,

    executePipeline: async (pipelineId, input, userId, helpers) => {
      logger.info('[AdventureBuildPipeline] starting', {
        context: LOG_CTX,
        metadata: { pipelineId, userId, bookId: input.bookId, hookId: input.hookId },
      });

      // -----------------------------------------------------------------------
      // 0. Load context (book, hook, characters, section excerpts)
      // -----------------------------------------------------------------------
      await helpers.updatePhase('load-context', undefined, 1);
      const ctx = await loadAdventureBuildContext(input);

      // -----------------------------------------------------------------------
      // 1. Create/lookup pending adventure row, flip to 'building'
      // -----------------------------------------------------------------------
      const sc = createJobServiceClient();
      const adventure = await createPendingAdventure(
        {
          bookId: input.bookId,
          hookId: input.hookId,
          title: ctx.hook.title,
          pitch: ctx.hook.pitch,
          buildStatus: 'building',
          buildJobId: pipelineId,
        },
        sc,
      );
      await updateAdventureBuildStatus(adventure.id, 'building', pipelineId, sc);

      try {
        // ---------------------------------------------------------------------
        // 2. Pass 1: Build Beats
        // ---------------------------------------------------------------------
        await helpers.updatePhase('build-beats', undefined, 10);
        let beatsResult = await spawnBuildBeats(helpers, input, ctx);
        // Code-resolved difficulty per COMBAT beat (and its combatMinigame).
        // The LLM no longer emits `difficulty`; the schema default seeds a
        // placeholder and this helper writes the curve-correct value.
        beatsResult = applyBeatsDifficulty(beatsResult, ctx.targetAgeGroup, ctx.bookType);

        // ---------------------------------------------------------------------
        // 3. Pass 2a: Build Cast (NPCs only)
        // ---------------------------------------------------------------------
        await helpers.updatePhase('build-cast', undefined, 30);
        let castResult = await spawnBuildCast(helpers, input, ctx, beatsResult);

        // ---------------------------------------------------------------------
        // 4. Pass 2b: Build Map (locations + NPC placement Record)
        // ---------------------------------------------------------------------
        await helpers.updatePhase('build-map', undefined, 40);
        let mapResult = await spawnBuildMap(
          helpers,
          input,
          ctx,
          beatsResult,
          castResult,
        );

        // Code-side completeness gate: surface missing placements as an explicit
        // deadlock so the retry-path (and operator logs) name the offending NPCs
        // instead of a downstream orphan-npc that's harder to attribute.
        mapResult = applyMapPlacementHelpers(castResult, mapResult, pipelineId, 0);
        let worldResult = assembleWorldResult(castResult, mapResult);

        // ---------------------------------------------------------------------
        // 5. Pass 3 (items → interactables → self) + Validate (code-only),
        //    phase-aware retry on !solvable.
        //
        // The validator runs in code (skeletonValidator.ts). When it flags
        // deadlocks, we re-roll only as far back as needed:
        //   - self-phase bug         → re-roll self only
        //   - interactables-phase    → re-roll interactables + self
        //   - items-phase            → re-roll items + interactables + self
        //   - map-phase              → re-roll map + items + interactables + self
        //   - cast-phase             → re-roll cast + map + items + interactables + self
        //   - beats-phase            → re-roll everything
        //
        // Re-rolling shallow phases on a deep bug never converges, so the
        // earlier scoping is essential for solvability + cost control.
        // estimateAdventureBuildCredits reserves the full 6-phase budget × 2
        // to cover the worst case (beats-phase deadlock + 1 retry).
        //
        // Between LLM passes, deterministic Code-helpers clean the LLM output
        // before assembly: items get re-located if their initialLocation is
        // invalid, NPC-name-colliding items are dropped, interactables with
        // dead useCombinations keys lose those keys, etc. See
        // buildActionsHelpers.ts.
        // ---------------------------------------------------------------------
        let itemsResult: BuildItemsOutput | null = null;
        let interactablesResult: BuildInteractablesOutput | null = null;
        let daresResult: BuildDaresOutput | null = null;
        let selfResult: BuildSelfOutput | null = null;
        let validateResult: SkeletonValidatorResult | null = null;
        let skeleton: AdventureSkeleton | null = null;

        for (let attempt = 0; attempt <= MAX_VALIDATE_RETRIES; attempt++) {
          const progressBase = 55 + attempt * 12;

          // --- Pass 3a: build-items -----------------------------------------
          await helpers.updatePhase('build-items', `attempt-${attempt + 1}`, progressBase);
          itemsResult = await spawnBuildItems(helpers, input, ctx, beatsResult, worldResult);
          itemsResult = applyItemsHelpers(itemsResult, worldResult, beatsResult, pipelineId, attempt);

          // --- Pass 3b: build-interactables (hotspots WITHOUT dare) --------
          await helpers.updatePhase('build-interactables', `attempt-${attempt + 1}`, progressBase + 3);
          interactablesResult = await spawnBuildInteractables(
            helpers,
            input,
            ctx,
            beatsResult,
            worldResult,
            itemsResult,
          );
          interactablesResult = applyInteractablesHelpers(
            interactablesResult,
            itemsResult,
            pipelineId,
            attempt,
          );

          // --- Pass 3b₂: build-dares (3-4 DARE definitions referenced by interactableId) ---
          // 2026-05-17 split: DARE generation isolated from build-interactables
          // to shrink per-pass schema-drift surface. The LLM picks 3-4
          // dramaturgically important chain/easter-egg hotspots and produces
          // DAREs for them; on schema-fail, only this pass re-rolls (~10s)
          // without touching Pass A.
          await helpers.updatePhase('build-dares', `attempt-${attempt + 1}`, progressBase + 6);
          daresResult = await spawnBuildDares(
            helpers,
            input,
            ctx,
            beatsResult,
            worldResult,
            itemsResult,
            interactablesResult,
          );
          daresResult = applyDaresHelpers(
            daresResult,
            interactablesResult,
            pipelineId,
            attempt,
          );
          daresResult = applyDaresDifficulty(daresResult, ctx.targetAgeGroup, ctx.bookType);

          // --- Pass 3c: build-self ------------------------------------------
          await helpers.updatePhase('build-self', `attempt-${attempt + 1}`, progressBase + 9);
          selfResult = await spawnBuildSelf(
            helpers,
            input,
            ctx,
            beatsResult,
            itemsResult,
            worldResult,
            interactablesResult,
          );
          selfResult = applySelfHelpers(selfResult, itemsResult, beatsResult, pipelineId, attempt);
          selfResult = applySelfDifficulty(selfResult, ctx.targetAgeGroup, ctx.bookType);

          skeleton = assembleSkeleton(
            ctx.hook,
            beatsResult,
            worldResult,
            itemsResult,
            interactablesResult,
            daresResult,
            selfResult,
            ctx,
          );

          // Deterministic post-processor: reconcile mismatched IDs (using
          // the beats manifest as canonical vocabulary), materialise orphan
          // facts, fix pickupable flags. Runs BEFORE the validator so common
          // coordination bugs don't burn pipeline retries.
          const post = postProcessSkeleton(skeleton, beatsResult.manifest);
          if (post.fixes.length > 0) {
            logger.info('[AdventureBuildPipeline] post-processor applied fixes', {
              context: LOG_CTX,
              metadata: {
                pipelineId,
                attempt: attempt + 1,
                fixCount: post.fixes.length,
                fixes: post.fixes,
              },
            });
            skeleton = post.skeleton;
          }

          await helpers.updatePhase('validate', `attempt-${attempt + 1}`, progressBase + 5);
          validateResult = validateSkeleton(skeleton, ctx.targets);

          if (validateResult.solvable) {
            break;
          }

          const retryPhase = deepestPhaseToRetry(validateResult.deadlocks);
          logger.warn('[AdventureBuildPipeline] not solvable, retrying from phase', {
            context: LOG_CTX,
            metadata: {
              pipelineId,
              attempt: attempt + 1,
              retryPhase,
              deadlocks: validateResult.deadlocks,
              rationale: validateResult.rationale,
            },
          });

          // Re-roll earlier passes when the deadlock is rooted upstream.
          // Skip on the last iteration — no point spawning re-rolls we
          // won't get to validate. The next loop iteration's items + inter +
          // self spawns are the actual re-roll for those phases.
          if (attempt < MAX_VALIDATE_RETRIES) {
            if (retryPhase === 'beats') {
              await helpers.updatePhase('build-beats', `re-roll-${attempt + 1}`, progressBase + 9);
              beatsResult = await spawnBuildBeats(helpers, input, ctx);
              beatsResult = applyBeatsDifficulty(beatsResult, ctx.targetAgeGroup, ctx.bookType);
              await helpers.updatePhase('build-cast', `re-roll-${attempt + 1}`, progressBase + 10);
              castResult = await spawnBuildCast(helpers, input, ctx, beatsResult);
              await helpers.updatePhase('build-map', `re-roll-${attempt + 1}`, progressBase + 11);
              mapResult = await spawnBuildMap(helpers, input, ctx, beatsResult, castResult);
              mapResult = applyMapPlacementHelpers(castResult, mapResult, pipelineId, attempt + 1);
              worldResult = assembleWorldResult(castResult, mapResult);
            } else if (retryPhase === 'cast') {
              // Cast bug (e.g. trigger-unreachable rooted in NPC missing).
              // Re-roll cast then map so the placement Record matches the
              // new cast.
              await helpers.updatePhase('build-cast', `re-roll-${attempt + 1}`, progressBase + 10);
              castResult = await spawnBuildCast(helpers, input, ctx, beatsResult);
              await helpers.updatePhase('build-map', `re-roll-${attempt + 1}`, progressBase + 11);
              mapResult = await spawnBuildMap(helpers, input, ctx, beatsResult, castResult);
              mapResult = applyMapPlacementHelpers(castResult, mapResult, pipelineId, attempt + 1);
              worldResult = assembleWorldResult(castResult, mapResult);
            } else if (retryPhase === 'map') {
              // Orphan-NPC + Map-internal bugs → re-roll only the Map pass.
              // Cast stays — its output was structurally fine, Map dropped
              // a placement.
              await helpers.updatePhase('build-map', `re-roll-${attempt + 1}`, progressBase + 11);
              mapResult = await spawnBuildMap(helpers, input, ctx, beatsResult, castResult);
              mapResult = applyMapPlacementHelpers(castResult, mapResult, pipelineId, attempt + 1);
              worldResult = assembleWorldResult(castResult, mapResult);
            }
            // retryPhase === 'items' | 'interactables' | 'self' → fall
            // through; next iteration spawns items + inter + self anew.
            // The items pass always runs first, so re-rolling from 'self'
            // still produces a fresh items output (cheap — no waste).
          }
        }

        if (!validateResult || !validateResult.solvable || !skeleton) {
          const reason =
            validateResult?.rationale ??
            'validation never produced a solvable skeleton';

          // Structured error: deadlocks list survives in cnt_adventures.build_error
          // as JSON for post-mortem analysis. The thrown Error keeps a human
          // readable message so PipelineJobOrchestrator's catch-block can
          // surface the same in sys_jobs_pipeline.error_message.
          await setAdventureBuildFailed(
            adventure.id,
            {
              message: reason,
              deadlocks: validateResult?.deadlocks ?? [],
              attempts: MAX_VALIDATE_RETRIES + 1,
            },
            sc,
          );

          const deadlockSummary =
            validateResult?.deadlocks.map((d) => d.kind).join(', ') ?? 'unknown';
          throw new Error(
            `Adventure build failed: ${reason} [deadlocks: ${deadlockSummary}]`,
          );
        }

        // ---------------------------------------------------------------------
        // 5b. Pass 7: Build Intro (narrative onboarding)
        //
        // Runs once on the validated skeleton. Soft-fail: if this throws, the
        // skeleton is finalised without `intro` and the frontend falls back
        // to the legacy render (location.description + beats[0].summary).
        // The pass doesn't depend on items/interactables/self structure, so
        // a failure here never warrants re-rolling structural passes.
        // ---------------------------------------------------------------------
        await helpers.updatePhase('build-intro', undefined, 88);
        try {
          const introResult = await spawnBuildIntro(helpers, input, ctx, skeleton);
          skeleton.intro = introResult.adventureIntro;
        } catch (err) {
          logger.warn('[AdventureBuildPipeline] build-intro pass failed — finalizing skeleton without intro', {
            context: LOG_CTX,
            metadata: {
              pipelineId,
              adventureId: adventure.id,
              error: (err as Error).message,
            },
          });
          // Skeleton stays without `intro` — frontend has fallback render.
        }

        // ---------------------------------------------------------------------
        // 5c. Compute deterministic walkthrough (solvability proof)
        //
        // Runs after validateSkeleton + build-intro on the finalised skeleton.
        // computeFullWalkthrough simulates the canonical solve path; a null
        // return means the planner could not find a winning sequence even
        // though validateSkeleton declared the skeleton solvable. That's a
        // contract violation between the two and warrants a hard build fail.
        // The skeleton.walkthrough field doubles as the build-time solvability
        // proof and the cached plan reference for dev tools (live hints
        // recompute against current state, not this list).
        // ---------------------------------------------------------------------
        await helpers.updatePhase('compute-walkthrough', undefined, 92);
        const walkthrough = computeFullWalkthrough(skeleton);
        if (walkthrough === null) {
          const msg =
            'Skeleton claims solvable but walkthrough engine cannot find a winning sequence — validator/walkthrough drift';
          // Debug: dump the failing skeleton to disk for local reproduction.
          // Safe to keep until the engine is hardened — this only fires on
          // a contract-violating build, which should be rare in production.
          try {
            const fs = await import('fs/promises');
            const path = await import('path');
            const dir = path.join(process.cwd(), 'logs', 'walkthrough-failures');
            await fs.mkdir(dir, { recursive: true });
            const file = path.join(
              dir,
              `${new Date().toISOString().replace(/[:.]/g, '-')}_${adventure.id}.json`,
            );
            await fs.writeFile(file, JSON.stringify(skeleton, null, 2), 'utf-8');
          } catch {
            // Swallow — disk write must never block the error path.
          }
          logger.error('[AdventureBuildPipeline] walkthrough generation failed', {
            context: LOG_CTX,
            metadata: {
              pipelineId,
              adventureId: adventure.id,
              startBeatId: skeleton.startBeatId,
              beatCount: skeleton.beats.length,
            },
          });
          await setAdventureBuildFailed(adventure.id, msg, sc);
          throw new Error(msg);
        }
        skeleton.walkthrough = walkthrough;
        logger.info('[AdventureBuildPipeline] walkthrough computed', {
          context: LOG_CTX,
          metadata: {
            pipelineId,
            adventureId: adventure.id,
            walkthroughSteps: walkthrough.length,
          },
        });

        // ---------------------------------------------------------------------
        // 6. Persist + flip to 'ready'
        // ---------------------------------------------------------------------
        await helpers.updatePhase('persist', undefined, 95);
        // TODO(translate-v2): A future Translate-Pass plugs in here.
        // It reads `skeleton`, calls a single LLM with all locale-record fields,
        // and writes back missing target-locale keys via Read-Merge-Write.
        // Shape contract: every Record<Locale, string> field stays multi-key-capable;
        // do NOT collapse to bare string anywhere downstream — the shape is the
        // extension point for the planned translation feature.
        await setAdventureSkeleton(adventure.id, skeleton, sc);

        logger.info('[AdventureBuildPipeline] complete', {
          context: LOG_CTX,
          metadata: {
            pipelineId,
            adventureId: adventure.id,
            naturalSize: ctx.hook.naturalSize,
            beats: skeleton.beats.length,
            npcs: skeleton.npcs.length,
            locations: skeleton.locations.length,
            items: skeleton.items.length,
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        await setAdventureBuildFailed(adventure.id, msg, sc);
        throw err;
      }
    },
  });

// ============================================================================
// Helpers — context loading
// ============================================================================

interface BuildContext {
  hook: AdventureHook;
  targetAgeGroup: AdventureEligibleAgeGroup;
  /**
   * Canonical book type — drives the code-side difficulty curve (novel →
   * medium/hard, young_adult → easy/medium, …). Falls back to ChildrensBook
   * when the book row lacks the field (safest default for the curve).
   */
  bookType: BookType;
  /** Deterministic build vorgaben derived from hook.naturalSize + age. */
  targets: BuildTargets;
  /** Book's language — drives prompt locale + LLM response language. */
  bookLanguage: 'de' | 'en';
  /**
   * Book-lore context as a pre-formatted prompt string. Injected at the
   * top of every build-pass prompt as the world-anchor block.
   */
  bookLoreText: string;
  /**
   * Structured section contexts from the Prep pipeline. Empty array
   * when Prep hasn't run (legacy code path). Build passes use these to
   * populate the lore block + as direct excerpts.
   */
  sectionContexts: AdventureSectionContext[];
  /** Bundle reference — passed to assembleSkeleton for bookLore materialisation. */
  bundle: AdventureContextBundle;
  /**
   * Full book characters (with persona). R-Item adventure-maxctx — was a
   * reduced `{id,name,role,description}` map before; persona fields are
   * now preserved end-to-end.
   */
  bookCharacters: Array<{
    id: string;
    name: string;
    role?: string;
    description?: string;
    traits?: string[];
    speakingStyle?: string;
    species?: string;
    isProtagonist?: boolean;
  }>;
  /**
   * Section excerpts retained for backwards-compat with existing build
   * prompts that still reference `bookExcerpts`. Now sourced from
   * sectionContexts (rendered as mining blocks) when available,
   * falling back to selected_draft snippets only when Prep hasn't run.
   */
  bookExcerpts: string[];
}

async function loadAdventureBuildContext(
  input: AdventureBuildInitiateRequest,
): Promise<BuildContext> {
  const sc = createJobServiceClient();

  const bundle = await loadAdventureContextBundle(input.bookId, sc);

  if (!bundle.targetAgeGroup) {
    throw new Error(
      `Adventure mode not eligible for targetAgeGroup="${bundle.rawAgeGroup}"`,
    );
  }
  const targetAgeGroup: AdventureEligibleAgeGroup = bundle.targetAgeGroup;

  // Find the requested hook
  const adventures = bundle.adventures;
  if (!adventures?.isPlayable || !adventures.hooks?.length) {
    throw new Error(
      `Book has no playable adventures (run Adventure Prep first)`,
    );
  }
  const hook = adventures.hooks.find((h) => h.id === input.hookId);
  if (!hook) {
    throw new Error(`Hook not found: ${input.hookId}`);
  }

  // Defensive: `naturalSize` is required by the hook schema but stored
  // hooks (pre-schema-tightening, test fixtures inserting raw JSONB
  // into book_data.adventures) can lack the field. Without a fallback,
  // `deriveTargets` produces NaN for every target, which silently
  // propagates into the build prompts as the literal string "NaN" and
  // causes the LLM to drastically under-build the adventure.
  if (!hook.naturalSize) {
    logger.warn(
      `[${LOG_CTX}] hook.naturalSize missing; falling back to 'standard' (hookId=${hook.id})`,
      { context: LOG_CTX },
    );
  }
  const naturalSize = hook.naturalSize ?? 'standard';
  const targets = deriveTargets(naturalSize, targetAgeGroup);

  // Section contexts are the primary source for the lore block.
  const sectionContexts = adventures.sectionContexts ?? [];

  // Render lore block (concept + characters + sectionContexts)
  const bookLoreText = formatBookLoreContext(
    {
      concept: bundle.concept,
      sparkSeed: bundle.sparkSeed,
      characters: bundle.characters,
      sectionContexts,
    },
    bundle.bookLanguage,
  );

  // bookExcerpts — render section contexts as mining blocks when Prep has
  // run; otherwise fall back to raw selected_draft snippets. Character
  // names are forwarded so items that duplicate sentient entities (e.g.
  // "Der Pfeifer" — a talking kettle) are stripped before the LLM sees
  // them.
  const charNames = bundle.characters.map((c) => c.name).filter(Boolean);
  const bookExcerpts: string[] =
    sectionContexts.length > 0
      ? sectionContexts.map((ctx) =>
          formatSectionContextForPrompt(ctx, bundle.bookLanguage, charNames),
        )
      : bundle.sections
          .map((s) => (s.content ?? '').slice(0, 600))
          .filter((s) => s.length > 0)
          .slice(0, 5);

  // Map full CharacterDetail → flat bookCharacters with persona preserved.
  const bookCharacters = bundle.characters.map((c) => ({
    id: c.entityId ?? c.name,
    name: c.name,
    role: c.role ?? undefined,
    description: c.description ?? undefined,
    traits: c.traits ?? undefined,
    speakingStyle: c.speakingStyle ?? undefined,
    species: c.species ?? undefined,
    isProtagonist: c.isProtagonist ?? undefined,
  }));

  // Resolve canonical BookType. Bundle stores it as `string | undefined`
  // (raw read from book_data.book.bookType). When missing or unrecognized,
  // default to ChildrensBook — the difficulty-resolver's safest fallback
  // (yields 'easy' across all positions for the 7-8 / 9-11 brackets).
  const bookType: BookType =
    bundle.bookType && isValidBookType(bundle.bookType)
      ? bundle.bookType
      : BookType.ChildrensBook;

  return {
    hook,
    targetAgeGroup,
    bookType,
    targets,
    bookLanguage: bundle.bookLanguage,
    bookLoreText,
    sectionContexts,
    bundle,
    bookCharacters,
    bookExcerpts,
  };
}

// ============================================================================
// Helpers — spawn each pass via PipelineExecutionHelpers
// ============================================================================

async function spawnBuildBeats(
  helpers: PipelineExecutionHelpers,
  input: Input,
  ctx: BuildContext,
): Promise<BuildBeatsOutput> {
  const model = await resolveModelForUseCase(USE_CASES.beats, undefined);

  return helpers.spawnLLMJob<Input, BuildBeatsOutput>(
    {
      useCase: USE_CASES.beats,
      module: 'Adventure',
      action: 'Adventure Beats Build',
      endpoint: '/api/adventure/build/initiate:beats',
      requestSchema: adventureBuildInitiateRequestSchema,

      executeLLMCall: async (childInput: Input): Promise<LLMCallResult<BuildBeatsOutput>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'creative');

        const req: BuildBeatsRequest = {
          prompt: {
            hook: ctx.hook,
            targetAgeGroup: ctx.targetAgeGroup,
            targets: ctx.targets,
            bookExcerpts: ctx.bookExcerpts,
            bookLoreText: ctx.bookLoreText,
          },
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: ctx.bookLanguage,
        };
        const result = await buildBeatsUseCase.execute(req);

        const r = result as typeof result & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
          costDollars?: number;
        };

        return {
          data: result.parsed,
          model: result.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: result.inputTokens ?? 0,
          outputTokens: result.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: r.costDollars ?? 0,
        };
      },

      domainPersistence: async (result) => result.data as BuildBeatsOutput,
    },
    input,
  );
}

async function spawnBuildCast(
  helpers: PipelineExecutionHelpers,
  input: Input,
  ctx: BuildContext,
  beatsResult: BuildBeatsOutput,
): Promise<BuildCastOutput> {
  const model = await resolveModelForUseCase(USE_CASES.cast, undefined);

  return helpers.spawnLLMJob<Input, BuildCastOutput>(
    {
      useCase: USE_CASES.cast,
      module: 'Adventure',
      action: 'Adventure Cast Build',
      endpoint: '/api/adventure/build/initiate:cast',
      requestSchema: adventureBuildInitiateRequestSchema,

      executeLLMCall: async (): Promise<LLMCallResult<BuildCastOutput>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'creative');

        const req: BuildCastRequest = {
          prompt: {
            hook: ctx.hook,
            beatsResult,
            bookExcerpts: ctx.bookExcerpts,
            bookCharacters: ctx.bookCharacters,
            manifest: beatsResult.manifest,
            targetAgeGroup: ctx.targetAgeGroup,
            bookLoreText: ctx.bookLoreText,
          },
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: ctx.bookLanguage,
        };
        const result = await buildCastUseCase.execute(req);

        const r = result as typeof result & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
          costDollars?: number;
        };

        return {
          data: result.parsed,
          model: result.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: result.inputTokens ?? 0,
          outputTokens: result.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: r.costDollars ?? 0,
        };
      },

      domainPersistence: async (result) => result.data as BuildCastOutput,
    },
    input,
  );
}

async function spawnBuildMap(
  helpers: PipelineExecutionHelpers,
  input: Input,
  ctx: BuildContext,
  beatsResult: BuildBeatsOutput,
  castResult: BuildCastOutput,
): Promise<BuildMapOutput> {
  const model = await resolveModelForUseCase(USE_CASES.map, undefined);

  return helpers.spawnLLMJob<Input, BuildMapOutput>(
    {
      useCase: USE_CASES.map,
      module: 'Adventure',
      action: 'Adventure Map Build',
      endpoint: '/api/adventure/build/initiate:map',
      requestSchema: adventureBuildInitiateRequestSchema,

      executeLLMCall: async (): Promise<LLMCallResult<BuildMapOutput>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'creative');

        const requiredOpenLocations = collectLocationIdsFromTriggers(beatsResult.beats);

        const req: BuildMapRequest = {
          prompt: {
            hook: ctx.hook,
            beatsResult,
            castResult,
            bookExcerpts: ctx.bookExcerpts,
            manifest: beatsResult.manifest,
            requiredOpenLocations,
            targetAgeGroup: ctx.targetAgeGroup,
            targets: ctx.targets,
            bookLoreText: ctx.bookLoreText,
          },
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: ctx.bookLanguage,
        };
        const result = await buildMapUseCase.execute(req);

        const r = result as typeof result & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
          costDollars?: number;
        };

        return {
          data: result.parsed,
          model: result.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: result.inputTokens ?? 0,
          outputTokens: result.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: r.costDollars ?? 0,
        };
      },

      domainPersistence: async (result) => result.data as BuildMapOutput,
    },
    input,
  );
}

// ============================================================================
// Cast + Map → BuildWorldOutput assembly
//
// Build-Actions and skeleton assembly consume the legacy BuildWorldOutput shape
// (npcs + locations[] with npcIds[] inline + startLocationId). We merge Cast
// and Map into that shape so the downstream pipeline stays unchanged.
//
// Completeness contract: every NPC from Cast must appear in Map.npcPlacements.
// Missing placements are an LLM contract violation; we degrade gracefully by
// treating the NPC as orphan — the validator's existing orphan-npc rule then
// surfaces the issue cleanly. Map.npcPlacements entries pointing at locations
// that don't exist are silently dropped (validator will catch the resulting
// orphan).
// ============================================================================

function assembleWorldResult(
  cast: BuildCastOutput,
  map: BuildMapOutput,
): BuildWorldOutput {
  const knownLocationIds = new Set(map.locations.map((l) => l.id));

  // Group npcs by their placement target. Unknown locationIds drop into a
  // "no-location" bucket which surfaces as orphan-npc in the validator.
  const placementsByLocation = new Map<string, string[]>();
  for (const [npcId, locationId] of Object.entries(map.npcPlacements)) {
    if (!knownLocationIds.has(locationId)) continue;
    const bucket = placementsByLocation.get(locationId) ?? [];
    bucket.push(npcId);
    placementsByLocation.set(locationId, bucket);
  }

  const locations = map.locations.map((loc) => ({
    ...loc,
    npcIds: placementsByLocation.get(loc.id) ?? [],
  }));

  return {
    npcs: cast.npcs,
    locations,
    startLocationId: map.startLocationId,
  };
}

async function spawnBuildItems(
  helpers: PipelineExecutionHelpers,
  input: Input,
  ctx: BuildContext,
  beatsResult: BuildBeatsOutput,
  worldResult: BuildWorldOutput,
): Promise<BuildItemsOutput> {
  const model = await resolveModelForUseCase(USE_CASES.items, undefined);

  return helpers.spawnLLMJob<Input, BuildItemsOutput>(
    {
      useCase: USE_CASES.items,
      module: 'Adventure',
      action: 'Adventure Items Build',
      endpoint: '/api/adventure/build/initiate:items',
      requestSchema: adventureBuildInitiateRequestSchema,

      executeLLMCall: async (): Promise<LLMCallResult<BuildItemsOutput>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'balanced');

        const req: BuildItemsRequest = {
          prompt: {
            hook: ctx.hook,
            beatsResult,
            worldResult,
            targetAgeGroup: ctx.targetAgeGroup,
            bookLoreText: ctx.bookLoreText,
          },
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: ctx.bookLanguage,
        };
        const result = await buildItemsUseCase.execute(req);

        const r = result as typeof result & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
          costDollars?: number;
        };

        return {
          data: result.parsed,
          model: result.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: result.inputTokens ?? 0,
          outputTokens: result.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: r.costDollars ?? 0,
        };
      },

      domainPersistence: async (result) => result.data as BuildItemsOutput,
    },
    input,
  );
}

async function spawnBuildInteractables(
  helpers: PipelineExecutionHelpers,
  input: Input,
  ctx: BuildContext,
  beatsResult: BuildBeatsOutput,
  worldResult: BuildWorldOutput,
  itemsResult: BuildItemsOutput,
): Promise<BuildInteractablesOutput> {
  const model = await resolveModelForUseCase(USE_CASES.interactables, undefined);

  return helpers.spawnLLMJob<Input, BuildInteractablesOutput>(
    {
      useCase: USE_CASES.interactables,
      module: 'Adventure',
      action: 'Adventure Interactables Build',
      endpoint: '/api/adventure/build/initiate:interactables',
      requestSchema: adventureBuildInitiateRequestSchema,

      executeLLMCall: async (): Promise<LLMCallResult<BuildInteractablesOutput>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'balanced');

        const req: BuildInteractablesRequest = {
          prompt: {
            hook: ctx.hook,
            beatsResult,
            worldResult,
            items: itemsResult.items,
            targetAgeGroup: ctx.targetAgeGroup,
            targets: ctx.targets,
            bookLoreText: ctx.bookLoreText,
          },
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: ctx.bookLanguage,
        };
        const result = await buildInteractablesUseCase.execute(req);

        const r = result as typeof result & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
          costDollars?: number;
        };

        return {
          data: result.parsed,
          model: result.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: result.inputTokens ?? 0,
          outputTokens: result.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: r.costDollars ?? 0,
        };
      },

      domainPersistence: async (result) => result.data as BuildInteractablesOutput,
    },
    input,
  );
}

/**
 * Spawn Pass 3b₂ — build-dares.
 *
 * 2026-05-17 split: DAREs (Class-C minigame content + dice-recovery) are
 * generated as a focused follow-up to build-interactables. The LLM picks
 * 3-4 dramaturgically important chain/easter-egg hotspots from the Pass-A
 * output and designs a DARE for each. The orchestrator merges the resulting
 * dareDefinitions[] back onto interactables in `assembleSkeleton` before
 * validation, so the persisted skeleton shape is unchanged.
 */
async function spawnBuildDares(
  helpers: PipelineExecutionHelpers,
  input: Input,
  ctx: BuildContext,
  beatsResult: BuildBeatsOutput,
  worldResult: BuildWorldOutput,
  itemsResult: BuildItemsOutput,
  interactablesResult: BuildInteractablesOutput,
): Promise<BuildDaresOutput> {
  const model = await resolveModelForUseCase(USE_CASES.dares, undefined);

  return helpers.spawnLLMJob<Input, BuildDaresOutput>(
    {
      useCase: USE_CASES.dares,
      module: 'Adventure',
      action: 'Adventure Dares Build',
      endpoint: '/api/adventure/build/initiate:dares',
      requestSchema: adventureBuildInitiateRequestSchema,

      executeLLMCall: async (): Promise<LLMCallResult<BuildDaresOutput>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'balanced');

        const req: BuildDaresRequest = {
          prompt: {
            hook: ctx.hook,
            beatsResult,
            worldResult,
            items: itemsResult.items,
            interactablesResult,
            targetAgeGroup: ctx.targetAgeGroup,
            bookType: ctx.bookType,
            targets: ctx.targets,
            bookLoreText: ctx.bookLoreText,
          },
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: ctx.bookLanguage,
        };
        const result = await buildDaresUseCase.execute(req);

        const r = result as typeof result & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
          costDollars?: number;
        };

        return {
          data: result.parsed,
          model: result.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: result.inputTokens ?? 0,
          outputTokens: result.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: r.costDollars ?? 0,
        };
      },

      domainPersistence: async (result) => result.data as BuildDaresOutput,
    },
    input,
  );
}

async function spawnBuildSelf(
  helpers: PipelineExecutionHelpers,
  input: Input,
  ctx: BuildContext,
  beatsResult: BuildBeatsOutput,
  itemsResult: BuildItemsOutput,
  worldResult: BuildWorldOutput,
  interactablesResult: BuildInteractablesOutput,
): Promise<BuildSelfOutput> {
  const model = await resolveModelForUseCase(USE_CASES.self, undefined);

  // Protagonist name resolution: pull the canonical "Du spielst als"-name
  // from the bookCharacters context (which is fed by cnt_book_entities).
  // Falls back to the first protagonist character if hook.playerEntityId
  // doesn't match anything, then to empty string (prompt prints a fallback
  // hint to the LLM in that case).
  const protagonist =
    ctx.bookCharacters.find((c) => c.id === ctx.hook.playerEntityId)
    ?? ctx.bookCharacters.find((c) => c.isProtagonist === true);
  const protagonistName = protagonist?.name ?? '';

  return helpers.spawnLLMJob<Input, BuildSelfOutput>(
    {
      useCase: USE_CASES.self,
      module: 'Adventure',
      action: 'Adventure Self Build',
      endpoint: '/api/adventure/build/initiate:self',
      requestSchema: adventureBuildInitiateRequestSchema,

      executeLLMCall: async (): Promise<LLMCallResult<BuildSelfOutput>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'balanced');

        const req: BuildSelfRequest = {
          prompt: {
            hook: ctx.hook,
            beatsResult,
            items: itemsResult.items,
            worldResult,
            interactablesResult,
            targetAgeGroup: ctx.targetAgeGroup,
            bookType: ctx.bookType,
            bookLoreText: ctx.bookLoreText,
            protagonistName,
          },
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: ctx.bookLanguage,
        };
        const result = await buildSelfUseCase.execute(req);

        const r = result as typeof result & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
          costDollars?: number;
        };

        return {
          data: result.parsed,
          model: result.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: result.inputTokens ?? 0,
          outputTokens: result.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: r.costDollars ?? 0,
        };
      },

      domainPersistence: async (result) => result.data as BuildSelfOutput,
    },
    input,
  );
}

async function spawnBuildIntro(
  helpers: PipelineExecutionHelpers,
  input: Input,
  ctx: BuildContext,
  skeleton: AdventureSkeleton,
): Promise<BuildIntroOutput> {
  const model = await resolveModelForUseCase(USE_CASES.intro, undefined);

  // Resolve the player display name from bookCharacters — same path the
  // Detail-Card uses. Hook.playerEntityId points at a cnt_book_entities.id,
  // matched against ctx.bookCharacters[].id. Falls back to the protagonist
  // character (isProtagonist === true), then to empty string (prompt prints
  // a fallback hint to the LLM in that case).
  const playerCharacter =
    ctx.bookCharacters.find((c) => c.id === ctx.hook.playerEntityId)
    ?? ctx.bookCharacters.find((c) => c.isProtagonist === true);
  const playerName = playerCharacter?.name ?? '';

  // Filter sectionContexts to the hook's sourceSectionIds so the prompt
  // only sees the sections that inspired THIS hook. Format with character
  // names for adventures-specific filtering of sentient-entity dupes.
  const charNames = ctx.bookCharacters.map((c) => c.name).filter(Boolean);
  const relevantSections = ctx.sectionContexts.filter((sc) =>
    ctx.hook.sourceSectionIds.includes(sc.id),
  );
  const sectionContextsText = relevantSections.length > 0
    ? relevantSections
        .map((scx) => formatSectionContextForPrompt(scx, ctx.bookLanguage, charNames))
        .join('\n\n')
    : undefined;

  return helpers.spawnLLMJob<Input, BuildIntroOutput>(
    {
      useCase: USE_CASES.intro,
      module: 'Adventure',
      action: 'Adventure Intro Build',
      endpoint: '/api/adventure/build/initiate:intro',
      requestSchema: adventureBuildInitiateRequestSchema,

      executeLLMCall: async (): Promise<LLMCallResult<BuildIntroOutput>> => {
        const sc = createJobServiceClient();
        const temperature = await resolveTemperature(sc, model, 'creative');

        const req: BuildIntroRequest = {
          prompt: {
            hook: ctx.hook,
            skeleton,
            targetAgeGroup: ctx.targetAgeGroup,
            bookLoreText: ctx.bookLoreText,
            sectionContextsText,
            playerName,
          },
          model,
          temperature,
          reasoningEffort: 'low',
          bookLanguage: ctx.bookLanguage,
        };
        const result = await buildIntroUseCase.execute(req);

        const r = result as typeof result & {
          provider?: string;
          reasoningTokens?: number;
          cacheReadTokens?: number;
          costDollars?: number;
        };

        return {
          data: result.parsed,
          model: result.model || model,
          provider: r.provider ?? 'unknown',
          inputTokens: result.inputTokens ?? 0,
          outputTokens: result.outputTokens ?? 0,
          reasoningTokens: r.reasoningTokens,
          cacheReadTokens: r.cacheReadTokens,
          costDollars: r.costDollars ?? 0,
        };
      },

      domainPersistence: async (result) => result.data as BuildIntroOutput,
    },
    input,
  );
}

// ============================================================================
// Between-pass helpers — wrap the deterministic buildActionsHelpers in a
// logger boundary so the orchestrator surfaces the diagnostics they emit.
// ============================================================================

/**
 * Run reconcileMapNpcPlacements + log any fixes. Designed to slot in between
 * spawnBuildMap and assembleWorldResult, on every code path that emits a
 * fresh mapResult (initial pass + each retry branch).
 *
 * Silent fix = no pipeline retry needed when the LLM made a recoverable typo
 * on a Cast NPC-ID. Unknown keys are dropped here; the resulting orphan-npc
 * deadlock is surfaced by the validator and routes through the standard
 * map-phase retry path.
 */
function applyMapPlacementHelpers(
  cast: BuildCastOutput,
  mapResult: BuildMapOutput,
  pipelineId: string,
  attempt: number,
): BuildMapOutput {
  const { result, fixes } = reconcileMapNpcPlacements(cast, mapResult);
  if (fixes.length > 0) {
    logger.info('[AdventureBuildPipeline] post-build-map placement reconcile applied', {
      context: LOG_CTX,
      metadata: {
        pipelineId,
        attempt: attempt + 1,
        fixes,
      },
    });
  }
  return result;
}

function applyItemsHelpers(
  itemsResult: BuildItemsOutput,
  worldResult: BuildWorldOutput,
  beatsResult: BuildBeatsOutput,
  pipelineId: string,
  attempt: number,
): BuildItemsOutput {
  const npcLocationIndex = new Map<string, string>();
  for (const loc of worldResult.locations) {
    for (const npcId of loc.npcIds) {
      if (!npcLocationIndex.has(npcId)) npcLocationIndex.set(npcId, loc.id);
    }
  }

  const reconciled = reconcileItemLocations(
    itemsResult.items,
    worldResult.locations,
    worldResult.startLocationId,
    npcLocationIndex,
  );
  const pickupable = enforcePickupableForRequiredItems(
    reconciled.items,
    beatsResult.beats,
  );
  const collision = dropItemsWithNpcNameCollision(pickupable.items, worldResult.npcs);

  const totalFixes = reconciled.fixes.length + pickupable.fixes.length + collision.drops.length;
  if (totalFixes > 0) {
    logger.info('[AdventureBuildPipeline] post-build-items helpers applied', {
      context: LOG_CTX,
      metadata: {
        pipelineId,
        attempt: attempt + 1,
        locationFixes: reconciled.fixes,
        pickupableFixes: pickupable.fixes,
        collisionDrops: collision.drops,
      },
    });
  }
  return { items: collision.items };
}

function applyInteractablesHelpers(
  interactablesResult: BuildInteractablesOutput,
  itemsResult: BuildItemsOutput,
  pipelineId: string,
  attempt: number,
): BuildInteractablesOutput {
  const cleaned = dropInteractablesReferencingUnknownItems(
    interactablesResult.interactables,
    itemsResult.items,
  );
  if (cleaned.fixes.length > 0) {
    logger.info('[AdventureBuildPipeline] post-build-interactables helpers applied', {
      context: LOG_CTX,
      metadata: {
        pipelineId,
        attempt: attempt + 1,
        fixes: cleaned.fixes,
      },
    });
  }
  return { interactables: cleaned.interactables };
}

function applySelfHelpers(
  selfResult: BuildSelfOutput,
  itemsResult: BuildItemsOutput,
  beatsResult: BuildBeatsOutput,
  pipelineId: string,
  attempt: number,
): BuildSelfOutput {
  const factIds = beatsResult.manifest.facts.map((f) => f.id);
  const cleaned = dropSelfUseCombosWithUnknownKeys(
    selfResult.playerSelf,
    itemsResult.items,
    factIds,
  );
  if (cleaned.drops.length > 0) {
    logger.info('[AdventureBuildPipeline] post-build-self helpers applied', {
      context: LOG_CTX,
      metadata: {
        pipelineId,
        attempt: attempt + 1,
        drops: cleaned.drops,
      },
    });
  }
  return { playerSelf: cleaned.self };
}

// ============================================================================
// Trigger reference extraction — passes structured info from beats to world
// ============================================================================

/**
 * Walk every beat's completion trigger; collect locationIds referenced via
 * `visited-location` predicates, pairing each with the latest beat that
 * needs it (so build-world can keep `requiredBeatId` ≤ that bound).
 */
function collectLocationIdsFromTriggers(
  beats: BuildBeatsOutput['beats'],
): Array<{ locationId: string; latestBeatId: number }> {
  const map = new Map<string, number>();
  const walk = (trigger: unknown, beatId: number): void => {
    if (!trigger || typeof trigger !== 'object') return;
    const t = trigger as { kind?: string; [k: string]: unknown };
    switch (t.kind) {
      case 'visited-location': {
        const ids = t.locationIds as string[] | undefined;
        if (!ids) return;
        for (const id of ids) {
          const existing = map.get(id);
          // Track the LOWEST beat — the location must be open by then.
          if (existing === undefined || beatId < existing) {
            map.set(id, beatId);
          }
        }
        return;
      }
      case 'all-of':
      case 'any-of': {
        const subs = t.triggers as unknown[] | undefined;
        subs?.forEach((s) => walk(s, beatId));
        return;
      }
    }
  };
  for (const b of beats) {
    walk((b as { completion?: unknown }).completion, b.id);
  }
  return Array.from(map.entries()).map(([locationId, latestBeatId]) => ({
    locationId,
    latestBeatId,
  }));
}

// ============================================================================
// Skeleton assembly — merge the 3 build passes into a canonical AdventureSkeleton
// ============================================================================

function assembleSkeleton(
  hook: AdventureHook,
  beatsResult: BuildBeatsOutput,
  worldResult: BuildWorldOutput,
  itemsResult: BuildItemsOutput,
  interactablesResult: BuildInteractablesOutput,
  daresResult: BuildDaresOutput,
  selfResult: BuildSelfOutput,
  ctx: BuildContext,
): AdventureSkeleton {
  // 2026-05-17 split: merge Pass-B DAREs onto Pass-A interactables by
  // `interactableId`. Persisted skeleton form has `dare` inline as before;
  // only the LLM-output intermediate shape was split. orphan DARE-refs
  // (`interactableId` not present in Pass A) were already dropped by
  // `applyDaresHelpers` before this point.
  const mergedInteractables = mergeDaresOntoInteractables(
    interactablesResult.interactables,
    daresResult.dares,
  );

  // Group interactables by locationId for attaching to locations
  const interactablesByLocation = new Map<string, Interactable[]>();
  for (const ix of mergedInteractables) {
    const list = interactablesByLocation.get(ix.locationId) ?? [];
    // Strip the locationId from the persisted interactable — it lives on the Location now.
    const { locationId: _ignored, ...rest } = ix;
    list.push(rest as unknown as Interactable);
    interactablesByLocation.set(ix.locationId, list);
  }

  // Post-merge tier-downgrade: a chain-tier interactable without an action
  // (no useCombinations AND no dare) is structurally invalid (no way to
  // gate-progress). 2026-05-17 split: this used to happen pre-merge in
  // applyInteractablesHelpers but that timing now misses the DARE-aware
  // case — Pass A interactables NEVER have a dare, so a chain w/o
  // useCombinations would always look broken. Post-merge is the right
  // place because dares from Pass B may have just made the action present.
  for (const [locId, ixList] of interactablesByLocation.entries()) {
    interactablesByLocation.set(
      locId,
      downgradeChainHotspotsWithoutActions(ixList) as unknown as Interactable[],
    );
  }

  const locations: AdventureLocation[] = worldResult.locations.map((l) => ({
    id: l.id,
    name: l.name,
    description: l.description,
    npcIds: l.npcIds,
    connectionIds: l.connectionIds,
    interactables: interactablesByLocation.get(l.id) ?? [],
    biome: l.biome,
    requiredBeatId: l.requiredBeatId,
  }));

  // Reachability hard-check: every location must be reachable from the
  // start via the connection graph. A disconnected island would soft-lock
  // the player. Throwing here triggers the pipeline retry-loop; after the
  // configured retries the pipeline fails cleanly and the user sees a
  // retry-able card. (See plan: Phase A.2.)
  const assertReachable = () => {
    const adjacency = new Map<string, string[]>();
    for (const l of locations) {
      adjacency.set(l.id, l.connectionIds);
    }
    // Mirror edges for safety — build-world is supposed to emit one
    // direction only, but defensive bidirectional traversal avoids
    // false positives if the LLM happened to emit both.
    for (const l of locations) {
      for (const target of l.connectionIds) {
        const back = adjacency.get(target);
        if (back && !back.includes(l.id)) {
          adjacency.set(target, [...back, l.id]);
        }
      }
    }
    const visited = new Set<string>();
    const queue: string[] = [worldResult.startLocationId];
    while (queue.length) {
      const id = queue.shift()!;
      if (visited.has(id)) continue;
      visited.add(id);
      for (const next of adjacency.get(id) ?? []) {
        if (!visited.has(next)) queue.push(next);
      }
    }
    const unreachable = locations.filter((l) => !visited.has(l.id)).map((l) => l.id);
    if (unreachable.length > 0) {
      throw new Error(
        `reachability: locations not reachable from start (${worldResult.startLocationId}): ${unreachable.join(', ')}`,
      );
    }
  };
  assertReachable();

  const npcs: AdventureNPC[] = worldResult.npcs.map((n) => ({
    id: n.id,
    name: n.name,
    role: n.role,
    bookEntityId: n.bookEntityId,
    dialogueHints: n.dialogueHints,
    initialStatus: n.initialStatus,
  }));

  const items: AdventureItem[] = itemsResult.items.map((i) => ({
    id: i.id,
    name: i.name,
    description: i.description,
    purpose: i.purpose,
    requiredForBeat: i.requiredForBeat,
    pickupable: i.pickupable,
    initialLocation: i.initialLocation,
  }));

  // Backfill Beat.requiredItems from Item.requiredForBeat so both sides stay
  // consistent. build-beats (Pass 1) cannot know the Item-IDs that Pass 3
  // will invent, so its requiredItems[] is often empty. Validator and runtime
  // engine both check beats[].requiredItems — without this sync they would
  // falsely report deadlocks for items that are actually gated correctly.
  const beats: AdventureBeat[] = (beatsResult.beats as AdventureBeat[]).map((b) => {
    const fromItems = items
      .filter((i) => i.requiredForBeat === b.id)
      .map((i) => i.id);
    if (fromItems.length === 0) return b;
    const existing = b.requiredItems ?? [];
    const merged = Array.from(new Set([...existing, ...fromItems]));
    return { ...b, requiredItems: merged };
  });

  // Phase-E: pass-through the Pass-3c playerSelf block — required by schema.
  // Cast away the Zod-inferred shape — types/adventure.types.ts is the
  // canonical runtime contract for this field.
  const playerSelf = selfResult.playerSelf as AdventureSkeleton['playerSelf'];

  // Materialise bookLore — frozen snapshot of the book identity. PLAY-TURN
  // reads this at runtime without needing DB joins to cnt_books or cnt_entities.
  const bookLore = materialiseBookLore(hook, ctx);

  return {
    schemaVersion: 1,
    beats,
    npcs,
    locations,
    items,
    startBeatId: beatsResult.startBeatId,
    startLocationId: worldResult.startLocationId,
    winCondition: beatsResult.winCondition,
    failCondition: beatsResult.failCondition,
    adventureGenre: hook.adventureGenre,
    themes: hook.themes,
    playerSelf,
    bookLore,
  };
}

/**
 * Build a self-contained AdventureBookLore snapshot for the skeleton.
 * Reads concept + characters + compressedSections from the BuildContext
 * and reduces them to the persisted form (single-locale where applicable).
 */
function materialiseBookLore(
  hook: AdventureHook,
  ctx: BuildContext,
): AdventureBookLore {
  const locale = ctx.bookLanguage;
  const concept = ctx.bundle.concept;
  const sectionMeta = new Map(
    ctx.bundle.sections.map((s) => [s.id, { name: s.name, sectionOrder: s.sectionOrder }]),
  );

  const characters: AdventureBookLoreCharacter[] = ctx.bundle.characters.map((c) => ({
    id: c.entityId ?? c.name,
    name: { [locale]: c.name },
    role: c.role ? { [locale]: c.role } : undefined,
    traits: c.traits ?? undefined,
    speakingStyle: c.speakingStyle ? { [locale]: c.speakingStyle } : undefined,
    appearance: c.appearance ? { [locale]: c.appearance } : undefined,
    species: c.species ?? undefined,
    age: c.age ?? undefined,
    gender: typeof c.gender === 'string' ? c.gender : undefined,
    isProtagonist: c.isProtagonist ?? undefined,
  }));

  // Section contexts are frozen verbatim — AdventureBookLoreSection
  // is now an alias for AdventureSectionContext, so we pass through.
  const sectionContexts: AdventureBookLoreSection[] = ctx.sectionContexts.map(
    (cs) => {
      const meta = sectionMeta.get(cs.id);
      return {
        ...cs,
        name: cs.name ?? meta?.name ?? undefined,
        sectionOrder: cs.sectionOrder ?? meta?.sectionOrder,
      };
    },
  );

  return {
    genre: concept?.genre
      ? {
          name: concept.genre.name,
          description: concept.genre.description,
        }
      : undefined,
    setting: concept?.setting
      ? {
          name: concept.setting.name,
          atmosphere: concept.setting.atmosphere,
          description: concept.setting.description,
          visualAesthetic: concept.setting.visualAesthetic,
        }
      : undefined,
    narrativeStyle: concept?.narrativeStyle
      ? {
          tone: concept.narrativeStyle.tone,
          tense: concept.narrativeStyle.tense,
          perspective: concept.narrativeStyle.perspective,
          linguisticStyle: concept.narrativeStyle.linguisticStyle,
          sentenceComplexity: concept.narrativeStyle.sentenceComplexity,
          temporalStructure: concept.narrativeStyle.temporalStructure,
          narrativeTechnique: concept.narrativeStyle.narrativeTechnique,
        }
      : undefined,
    writingGuidance: concept?.writingGuidance
      ? {
          avoidances: concept.writingGuidance.avoidances,
          descriptionDensity: concept.writingGuidance.descriptionDensity,
        }
      : undefined,
    plot: concept?.plot
      ? {
          premise: concept.plot.premise,
          keyMoments: concept.plot.keyMoments,
        }
      : undefined,
    themes: hook.themes ?? [],
    characters,
    sectionContexts,
    sparkSeed: ctx.bundle.sparkSeed,
    narrativeFraming: hook.narrativeFraming,
  };
}
