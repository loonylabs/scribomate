/**
 * Illustrated Book (Lite) Pipeline Orchestrator
 *
 * Sequential one-click pipeline that produces a complete illustrated book
 * from ONE user input (style ID). Reuse-first: all content UseCases are the
 * same as in Advanced mode — Lite is just the scripted onboarding path.
 * Output lands in the standard tables (`cnt_entities` +
 * `book_data.illustration`), so users can switch to Advanced seamlessly
 * and carry on.
 *
 * Phases:
 *   1.  characters_pass1     → extractCharactersUnifiedUseCase (LLM)
 *   2.  characters_pass2     → extractCharacterPersonaPass2UseCase (LLM)
 *   3.  per character:       generateCharacterImagePromptUseCase (LLM)
 *                            + processCharacterImageJob (TTI export child)
 *   4.  per section, sequentially:
 *        a. discoverSectionMomentUseCase (Flash, with existingMoments) (LLM)
 *        b. generateMomentImagePromptUseCase (LLM)
 *        c. processSectionImageJob (TTI export child)
 *
 * First pipeline to use `helpers.spawnExportJob` — the TTI children are
 * funded from the pipeline reservation via the
 * `spawn_pipeline_child_export_job` RPC (see migration
 * `20260508100000_pipeline_export_children.sql`).
 */

import { z } from 'zod';
import { PipelineJobOrchestrator } from '../PipelineJobOrchestrator';
import { calculateWorstCaseCredits } from '../creditReservation';
import { createJobServiceClient } from '../serviceClient';
import { extractCharactersUnifiedUseCase } from '@/usecases/ai-usecases/illustration';
import {
  extractCharacterPersonaPass2UseCase,
  type PersonaPass2UnifiedCharacter,
  type PersonaPass2ExistingCharacter,
} from '@/usecases/ai-usecases/character/extract-character-persona-pass2.usecase';
import { generateCharacterImagePromptUseCase } from '@/usecases/ai-usecases/illustration/GenerateCharacterImagePromptUseCase';
import { generateMomentImagePromptUseCase } from '@/usecases/ai-usecases/illustration/GenerateMomentImagePromptUseCase';
import { discoverSectionMomentUseCase } from '@/usecases/ai-usecases/illustration/DiscoverSectionMomentUseCase';
import {
  buildDiscoveredMoment,
  persistDiscoveredMoment,
} from '@/lib/services/illustration/sectionMomentDomain';
import { persistVisualExtraction } from './helpers/extractCharactersVisualPersistence';
import { upsertCharacterPersonaData } from '@/lib/services/entities/upsertCharacterDomain';
import { ensureBookHasWorld } from '@/lib/services/entities/ensureBookHasWorld';
import { coerceGender } from '@/lib/api/schemas/entity.schemas';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';
import { processCharacterImageJob } from '@/app/api/exports/character-image/initiate/processCharacterImageJob';
import { processSectionImageJob } from '@/app/api/exports/section-image/initiate/processSectionImageJob';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type { LLMCallResult, SupabaseServiceClient, PipelineJobConfig } from '../types';
import type { SceneLocation } from '@/shared/types/tti.scene.types';
import type { SectionMoment } from '@/shared/types/tti.moment.types';

// ============================================================================
// USE-CASE IDENTIFIERS (canonical names from model-availability.config.ts)
// ============================================================================

const VISUAL_USE_CASE = 'illustration-extract-characters' as const;
const PERSONA_USE_CASE = 'extract-character-persona-pass2' as const;
const CHAR_PROMPT_USE_CASE = 'illustration-generate-character-prompt' as const;
const MOMENT_USE_CASE = 'illustration-discover-section-moment' as const;
const MOMENT_PROMPT_USE_CASE = 'illustration-generate-moment-prompt' as const;

/**
 * Worst-case TTI credit estimate per generated image.
 * Imagen-3 / Gemini-Pro-Image typical pricing rounded up. Refined later via
 * the central exec config — for v1 a constant is acceptable; the pipeline's
 * top-up safety net (`top_up_pipeline_reservation`) covers genuine drift.
 */
const TTI_WORST_CASE_CREDITS = 25;

/**
 * Lite-specific model overrides (product decision):
 * - Discover-Section-Moment runs on Flash, not Pro (good enough for 1 moment
 *   per section in a Lite-onboarding context, much cheaper).
 * - Reasoning is disabled for the three small/structured-output UseCases
 *   (char-image-prompt, moment-image-prompt, discover-moment) — they don't
 *   benefit from chain-of-thought and reasoning tokens are pure cost.
 */
const LITE_NO_REASONING = 'none' as const;

/** Max characters for credit estimation (real count discovered after Pass 1). */
const K_MAX_CHARACTERS = 8;

/** Max sections for credit estimation (real count loaded from book at start). */
const N_MAX_SECTIONS = 12;

const LOG_CTX = 'IllustratedBookLitePipeline';

// ============================================================================
// REQUEST SCHEMA
// ============================================================================

export const illustratedBookLiteInputSchema = z.object({
  bookId: z.string().uuid(),
  /** ID of the StyleReference selected by the user (one of the liteFeatured set). */
  styleId: z.string().min(1),
  /** UI sets this true after the confirm-modal — pipeline doesn't gate on it,
   *  it's purely an explicit acknowledgement from the frontend that the user
   *  agreed to overwrite existing data. */
  confirmedOverwrite: z.boolean().optional(),
});

export type IllustratedBookLiteInput = z.infer<typeof illustratedBookLiteInputSchema>;

// ============================================================================
// CONTEXT-LOADING — book + sections + minimal storyTitle/premise
// ============================================================================

interface BookContext {
  bookId: string;
  bookLanguage: 'de' | 'en';
  storyTitle: string;
  premise: string;
  sections: Array<{ id: string; title: string; content: string }>;
}

async function loadBookContext(
  supabase: SupabaseServiceClient,
  bookId: string,
): Promise<BookContext> {
  const { data: book, error: bookError } = await supabase
    .from('cnt_books')
    .select('id, title, book_data')
    .eq('id', bookId)
    .maybeSingle();

  if (bookError || !book) {
    throw new Error(`Lite pipeline: book not found (bookId=${bookId})`);
  }

  const bd = (book.book_data as { book?: { language?: 'de' | 'en'; plot?: { description?: string } } } | null)?.book ?? {};
  const bookLanguage = bd.language ?? 'de';
  const storyTitle = book.title ?? 'Untitled';
  const premise = bd.plot?.description ?? '';

  const { data: sectionRows, error: secError } = await supabase
    .from('cnt_book_sections')
    .select('id, name, section_order, selected_draft, rewrite')
    .eq('book_id', bookId)
    .order('section_order', { ascending: true });

  if (secError) {
    throw new Error(`Lite pipeline: failed to load sections (${secError.message})`);
  }

  type DraftSlice = { content?: string } | null | undefined;
  const allSections = (sectionRows ?? []).map((row) => ({
    id: row.id,
    title: row.name ?? '',
    content:
      ((row.rewrite as DraftSlice)?.content) ??
      ((row.selected_draft as DraftSlice)?.content) ??
      '',
  }));

  if (allSections.length === 0) {
    throw new Error('Lite pipeline: book has no sections to illustrate');
  }

  // Filter sections without written content. The pipeline's Phase 3 LLM
  // calls would otherwise burn credits on empty input and produce garbage
  // images. Either the section-writer hasn't run yet, or the user's flow
  // didn't populate selected_draft. Better to fail fast (or skip the empty
  // ones) than silently spend.
  const sections = allSections.filter((s) => s.content.trim().length > 0);
  if (sections.length === 0) {
    throw new Error(
      'Lite pipeline: all sections are empty — write or generate the story content before running Lite',
    );
  }
  if (sections.length < allSections.length) {
    logger.warn('Lite pipeline: skipping empty sections', {
      context: 'IllustratedBookLitePipeline.loadBookContext',
      metadata: {
        bookId,
        totalSections: allSections.length,
        sectionsWithContent: sections.length,
        skippedSectionIds: allSections.filter((s) => !s.content.trim()).map((s) => s.id),
      },
    });
  }

  return { bookId, bookLanguage, storyTitle, premise, sections };
}

// ============================================================================
// LLMCallResult helper — keeps executeLLMCall callsites compact
// ============================================================================

function llmResult<T>(
  data: T,
  raw: { model?: string; provider?: string; inputTokens?: number; outputTokens?: number; reasoningTokens?: number; cacheReadTokens?: number; costDollars?: number },
  fallbackModel: string,
): LLMCallResult<T> {
  return {
    data,
    model: raw.model || fallbackModel,
    provider: raw.provider ?? 'unknown',
    inputTokens: raw.inputTokens ?? 0,
    outputTokens: raw.outputTokens ?? 0,
    reasoningTokens: raw.reasoningTokens,
    cacheReadTokens: raw.cacheReadTokens,
    costDollars: raw.costDollars ?? 0,
  };
}

// ============================================================================
// PIPELINE BODY (exported for unit-testability)
// ============================================================================

export async function estimateIllustratedBookLiteCredits(): Promise<number> {
  // We don't know real K (characters) at estimate-time and we'd need an
  // extra DB-roundtrip to know real N (sections), so we use upper bounds.
  // The orchestrator's top-up mechanism covers drift if real counts exceed.
  const visualCost = await calculateWorstCaseCredits(VISUAL_USE_CASE, undefined);
  const personaCost = await calculateWorstCaseCredits(PERSONA_USE_CASE, undefined);
  const charPromptCost = await calculateWorstCaseCredits(CHAR_PROMPT_USE_CASE, undefined);
  const momentCost = await calculateWorstCaseCredits(MOMENT_USE_CASE, undefined);
  const momentPromptCost = await calculateWorstCaseCredits(MOMENT_PROMPT_USE_CASE, undefined);

  const charImagesPhase = K_MAX_CHARACTERS * (charPromptCost + TTI_WORST_CASE_CREDITS);
  const sectionsPhase = N_MAX_SECTIONS * (momentCost + momentPromptCost + TTI_WORST_CASE_CREDITS);

  return visualCost + personaCost + charImagesPhase + sectionsPhase;
}

export const executeIllustratedBookLitePipeline: PipelineJobConfig<IllustratedBookLiteInput>['executePipeline'] =
  async (pipelineId, input, userId, helpers) => {
    const supabase = createJobServiceClient();
    const visualModel = (await resolveModelForUseCase(VISUAL_USE_CASE, undefined));
    const personaModel = (await resolveModelForUseCase(PERSONA_USE_CASE, undefined));
    const charPromptModel = (await resolveModelForUseCase(CHAR_PROMPT_USE_CASE, undefined));
    // Moment discovery uses the UseCase's central default tier (superBudget →
    // Vertex). We deliberately do NOT force the 'allround' tier here: under the
    // EU model mix, 'allround' resolves to Kimi K2.5 on AWS Bedrock,
    // which needs BEDROCK_API_KEY and would break the Lite flow. Passing no tier
    // override also keeps spawn aligned with the estimate below
    // (calculateWorstCaseCredits(MOMENT_USE_CASE, undefined)) — no reservation drift.
    const momentModel = await resolveModelForUseCase(MOMENT_USE_CASE, undefined);
    const momentPromptModel = (await resolveModelForUseCase(MOMENT_PROMPT_USE_CASE, undefined));

    logger.info('Lite pipeline starting', {
      context: LOG_CTX,
      metadata: { pipelineId, userId, bookId: input.bookId, styleId: input.styleId },
    });

    // -----------------------------------------------------------------------
    // 0. Load book context
    // -----------------------------------------------------------------------
    await helpers.updatePhase('load', undefined, 1);
    const ctx = await loadBookContext(supabase, input.bookId);

    // Persist the section count into result_summary so the frontend mapper
    // can render the full Phase-3 step list with pending placeholders before
    // any moment-jobs spawn. plannedCharacters lands here after Pass 2.
    await supabase
      .from('sys_jobs_pipeline')
      .update({ result_summary: { plannedSections: ctx.sections.length } as Json })
      .eq('id', pipelineId);

    // -----------------------------------------------------------------------
    // Phase 1a: Characters — Pass 1 (Visual-extract)
    // -----------------------------------------------------------------------
    await helpers.updatePhase('characters', 'pass1', 5);

    type VisualChildInput = {
      bookId: string;
      storyTitle: string;
      premise: string;
      sections: Array<{ title: string; content: string }>;
      bookLanguage: 'de' | 'en';
    };
    type VisualResultData = {
      /** Raw LLM output threaded through to domainPersistence so we don't
       *  re-execute the UseCase. Field name MUST be `characters` because
       *  `useIllustrationExport`'s auto-resume reads `result_data?.characters`
       *  to lazy-save orphaned extractions on Studio mount — and uses that
       *  to set `isStarted = true`, which is what suppresses the Advanced-mode
       *  auto-extraction trigger in `setSimpleMode`. */
      characters: unknown[];
    };

    const visualChildInput: VisualChildInput = {
      bookId: input.bookId,
      storyTitle: ctx.storyTitle,
      premise: ctx.premise,
      sections: ctx.sections.map((s) => ({ title: s.title, content: s.content })),
      bookLanguage: ctx.bookLanguage,
    };

    const visualSchema = z.object({
      bookId: z.string().uuid(),
      storyTitle: z.string(),
      premise: z.string(),
      sections: z.array(z.object({ title: z.string(), content: z.string() })),
      bookLanguage: z.enum(['de', 'en']),
    }) as z.ZodType<VisualChildInput>;

    await helpers.spawnLLMJob<VisualChildInput, VisualResultData>({
      useCase: VISUAL_USE_CASE,
      module: 'Export Studio',
      action: 'Characters Extract',
      endpoint: '/api/ai/illustration/illustrated-book-lite:visual',
      requestSchema: visualSchema,
      executeLLMCall: async (cIn) => {
        const r = await extractCharactersUnifiedUseCase.execute({
          prompt: {
            storyTitle: cIn.storyTitle,
            premise: cIn.premise || '',
            sections: cIn.sections,
            mainCharacter: undefined,
            supportingCharacters: [],
            existingCharacters: [],
          },
          model: visualModel,
          bookId: cIn.bookId,
          bookLanguage: cIn.bookLanguage,
          mode: 'all-characters',
          source: 'whiteboard',
        });
        // Thread the full character list through `data` so domainPersistence
        // can reuse it without re-executing the UseCase. Note: the eventual
        // result_data uses the slim IllustrationCharacter[] overlay (set in
        // domainPersistence below), not the raw ExtractedCharacter[] — that
        // matches what `useIllustrationExport`'s resume-lookup expects.
        return llmResult<VisualResultData>(
          { characters: (r.characters ?? []) as unknown[] },
          r as unknown as Record<string, number | string | undefined>,
          visualModel,
        );
      },
      domainPersistence: async (result, cIn, runUserId, sb) => {
        const characters = (result.data as VisualResultData).characters;
        const persisted = await persistVisualExtraction(
          { characters: characters as never },
          {
            bookId: cIn.bookId,
            storyTitle: cIn.storyTitle,
            premise: cIn.premise,
            sections: cIn.sections,
            bookLanguage: cIn.bookLanguage,
            mode: 'all-characters',
          } as never,
          runUserId,
          sb,
        );

        // Write the slim IllustrationCharacter[] overlay into
        // `book_data.illustration.characters[]`. The Advanced flow does this
        // implicitly via `saveIllustrationData({ characters })` in
        // `useIllustrationExport.extractCharacters`. Without it, two things
        // break:
        //   1. `bookDataRepo.updateCharacterImage` can't find the character to
        //      attach the variantRender — image-write logs a warning and
        //      silently no-ops on the book-data side (entity-data still works).
        //   2. Studio Advanced's auto-init reads `book_data.illustration` to
        //      decide whether to trigger the extraction pipeline. Empty array
        //      → it re-extracts and OVERWRITES our Lite work.
        const slimOverlay = (persisted.result as { characters?: unknown[] }).characters ?? [];
        const { data: bookRow } = await sb
          .from('cnt_books')
          .select('book_data')
          .eq('id', cIn.bookId)
          .single();
        const bd = (bookRow?.book_data as Record<string, unknown>) ?? {};
        const illustration = (bd.illustration as Record<string, unknown>) ?? {};
        await sb
          .from('cnt_books')
          .update({
            book_data: {
              ...bd,
              illustration: {
                ...illustration,
                characters: slimOverlay,
              },
            } as Json,
          })
          .eq('id', cIn.bookId);

        // Return the slim overlay as canonical result_data so that
        // useIllustrationExport's auto-resume can lazy-save it via PATCH and
        // set isStarted=true — preventing Studio Advanced from re-triggering
        // a duplicate extraction.
        return { characters: slimOverlay };
      },
    }, visualChildInput);

    // -----------------------------------------------------------------------
    // Phase 1b: Characters — Pass 2 (Persona-Refine)
    // -----------------------------------------------------------------------
    await helpers.updatePhase('characters', 'pass2', 15);

    const rosterAfterPass1 = await loadBookCharacterDetails(input.bookId, supabase);
    const unifiedCharacters: PersonaPass2UnifiedCharacter[] = rosterAfterPass1.map((r) => ({
      name: r.name,
      gender: r.gender,
      species: r.species,
    }));
    const existingCharactersWithPersona: PersonaPass2ExistingCharacter[] = rosterAfterPass1
      .filter((r) => (r.traits && r.traits.length > 0) || r.speakingStyle || r.description)
      .map((r) => ({
        name: r.name,
        description: r.description,
        traits: r.traits,
        speakingStyle: r.speakingStyle,
        gender: r.gender,
        species: r.species,
        role: r.role,
        isProtagonist: r.isProtagonist,
      }));

    type PersonaChildInput = VisualChildInput;
    type PersonaResultData = {
      /** Raw LLM character list threaded through so domainPersistence can
       *  upsert without re-executing the UseCase. */
      personaCharacters: unknown[];
    };

    const personaChildInput: PersonaChildInput = visualChildInput;

    await helpers.spawnLLMJob<PersonaChildInput, PersonaResultData>({
      useCase: PERSONA_USE_CASE,
      module: 'Export Studio',
      action: 'Character Persona Extract',
      endpoint: '/api/ai/illustration/illustrated-book-lite:persona',
      requestSchema: visualSchema,
      executeLLMCall: async (cIn) => {
        const r = await extractCharacterPersonaPass2UseCase.execute({
          prompt: '',
          promptInput: {
            storyTitle: cIn.storyTitle,
            premise: cIn.premise,
            sections: cIn.sections,
            unifiedCharacters,
            existingCharactersWithPersona,
          },
          model: personaModel,
          bookLanguage: cIn.bookLanguage,
        });
        return llmResult<PersonaResultData>(
          { personaCharacters: (r.parsed?.characters ?? []) as unknown[] },
          r as unknown as Record<string, number | string | undefined>,
          personaModel,
        );
      },
      domainPersistence: async (result, cIn, runUserId, sb) => {
        const characters = (result.data as PersonaResultData).personaCharacters as Array<{
          name?: string;
          description?: string;
          traits?: string[];
          speakingStyle?: string;
          gender?: string;
          species?: string;
          age?: string | number;
          role?: string;
          isProtagonist?: boolean;
        }>;

        const { worldId } = await ensureBookHasWorld({
          supabase: sb,
          userId: runUserId,
          bookId: cIn.bookId,
          bookTitle: cIn.storyTitle,
        });
        const { EntityRepository } = await import('@/repositories/entity.repository');
        const existingEntities = await new EntityRepository(sb).loadByType(
          worldId,
          runUserId,
          'character',
        );

        let upsertedCount = 0;
        for (let i = 0; i < characters.length; i++) {
          const c = characters[i];
          if (!c.name) continue;
          await upsertCharacterPersonaData({
            supabase: sb,
            userId: runUserId,
            worldId,
            bookId: cIn.bookId,
            name: c.name,
            description: c.description,
            persona: {
              traits: c.traits ?? [],
              speakingStyle: c.speakingStyle,
              sourceUseCase: 'extract-character-persona-pass2',
            },
            identity: {
              gender: coerceGender(c.gender),
              species: c.species,
              age: c.age != null ? String(c.age) : undefined,
              role: c.role,
              isProtagonist: c.isProtagonist,
            },
            role: c.isProtagonist ? 'protagonist' : c.role,
            displayOrder: i,
            existingEntities,
          });
          upsertedCount += 1;
        }

        return { personaCharacters: characters };
      },
    }, personaChildInput);

    // -----------------------------------------------------------------------
    // Phase 2: Character images — per character: prompt + TTI
    // -----------------------------------------------------------------------
    await helpers.updatePhase('character-images', undefined, 25);

    const charactersForImaging = await loadBookCharacterDetails(input.bookId, supabase);

    // Now that we know K, store it on the pipeline so the mapper can render
    // pending placeholders for Phase 2 + Phase 3 step list completeness.
    await supabase
      .from('sys_jobs_pipeline')
      .update({
        result_summary: {
          plannedSections: ctx.sections.length,
          plannedCharacters: charactersForImaging.length,
        } as Json,
      })
      .eq('id', pipelineId);

    // Build entityId → slim-overlay-id map. The slim overlay we wrote in
    // Pass 1 uses the LLM's ExtractedCharacter.id as `id` (and the entity
    // UUID as `entityId`). When we call processCharacterImageJob below we
    // must pass `characterId = overlay.id` — that's what bookDataRepo
    // .updateCharacterImage matches against (`c.id === characterId`) when
    // attaching the rendered image to the overlay's defaultRender. Passing
    // the entity UUID instead silently no-ops on the book-data side, leaving
    // the Advanced character-detail with no image (entity image_data still
    // works).
    const { data: bookRowForOverlay } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', input.bookId)
      .single();
    const overlayCharacters = (((bookRowForOverlay?.book_data as Record<string, unknown> | null)?.illustration as Record<string, unknown> | undefined)?.characters
      ?? []) as Array<{ id: string; entityId?: string }>;
    const entityIdToOverlayId = new Map<string, string>();
    for (const oc of overlayCharacters) {
      if (oc.entityId) entityIdToOverlayId.set(oc.entityId, oc.id);
    }

    for (let i = 0; i < charactersForImaging.length; i++) {
      const ch = charactersForImaging[i];
      const phaseProgress = 25 + Math.round(((i + 1) / Math.max(charactersForImaging.length, 1)) * 25);
      await helpers.updatePhase('character-images', `character-${i + 1}`, phaseProgress);

      // 2a. Generate optimized prompt via LLM
      type CharPromptInput = { characterName: string; visualDescription: string; bookLanguage: 'de' | 'en' };
      type CharPromptResult = { prompt: string };

      const charPromptInput: CharPromptInput = {
        characterName: ch.name,
        visualDescription: ch.appearance ?? ch.description ?? '',
        bookLanguage: ctx.bookLanguage,
      };
      const charPromptSchema = z.object({
        characterName: z.string(),
        visualDescription: z.string(),
        bookLanguage: z.enum(['de', 'en']),
      }) as z.ZodType<CharPromptInput>;

      const promptResult = await helpers.spawnLLMJob<CharPromptInput, CharPromptResult>({
        useCase: CHAR_PROMPT_USE_CASE,
        module: 'Export Studio',
        action: 'Illustration Prompt Create',
        endpoint: '/api/ai/illustration/illustrated-book-lite:char-prompt',
        requestSchema: charPromptSchema,
        executeLLMCall: async (cIn) => {
          const r = await generateCharacterImagePromptUseCase.execute({
            prompt: { characterName: cIn.characterName, visualDescription: cIn.visualDescription },
            bookLanguage: cIn.bookLanguage,
            model: charPromptModel,
            reasoningEffort: LITE_NO_REASONING,
          });
          return llmResult<CharPromptResult>(
            { prompt: r.prompt },
            r as unknown as Record<string, number | string | undefined>,
            charPromptModel,
          );
        },
        domainPersistence: async (result) => ({ prompt: (result.data as CharPromptResult).prompt }),
      }, charPromptInput);

      // 2b. TTI via Export-Child
      if (!ch.entityId) {
        logger.warn('Lite pipeline — character without entityId, skipping image', {
          context: LOG_CTX,
          metadata: { characterName: ch.name },
        });
        continue;
      }
      // Resolve overlay-id (matches book_data.illustration.characters[].id) so
      // the worker's bookDataRepo.updateCharacterImage finds the right slot.
      const overlayId = entityIdToOverlayId.get(ch.entityId) ?? ch.entityId;

      await helpers.spawnExportJob(
        {
          exportType: 'character-image-variant',
          estimatedCredits: TTI_WORST_CASE_CREDITS,
          bookId: input.bookId,
          initialMetadata: { characterId: overlayId, characterName: ch.name } as Json,
        },
        async (jobId, runUserId) => {
          await processCharacterImageJob(
            jobId,
            runUserId,
            {
              bookId: input.bookId,
              characterId: overlayId,
              characterName: ch.name,
              visualDescription: ch.appearance ?? ch.description ?? '',
              optimizedPrompt: promptResult.prompt,
              styleReferenceIds: [input.styleId],
              entityId: ch.entityId,
              worldId: ch.worldId ?? undefined,
            },
            { bookTitle: ctx.storyTitle },
          );
        },
      );
    }

    // -----------------------------------------------------------------------
    // Build character-reference map for Phase 3 section-image generation.
    // After Phase 2 every character has at least one image variant in
    // cnt_entities.image_data — we read the active image's storagePath here
    // so each section TTI call can pass full character references for visual
    // consistency. Without this, section images render characters from text
    // alone and look nothing like the character portraits.
    // -----------------------------------------------------------------------
    const { data: entitiesAfterPhase2 } = await supabase
      .from('cnt_entities')
      .select('id, name, image_data, data')
      .in('id', charactersForImaging.map((c) => c.entityId).filter((id): id is string => !!id));

    interface CharacterRefEntry {
      id: string;
      name: string;
      description: string;
      storagePath: string;
    }
    const characterRefMap = new Map<string, CharacterRefEntry>();
    for (const e of entitiesAfterPhase2 ?? []) {
      const imageData = e.image_data as { images?: Array<{ storagePath?: string }>; activeImageIndex?: number } | null;
      const images = imageData?.images ?? [];
      const activeIdx = imageData?.activeImageIndex ?? Math.max(0, images.length - 1);
      const active = images[activeIdx];
      if (!active?.storagePath) continue;
      const data = (e.data as { description?: string; appearance?: string } | null) ?? {};
      const entry: CharacterRefEntry = {
        id: e.id,
        name: e.name,
        description: data.appearance ?? data.description ?? '',
        storagePath: active.storagePath,
      };
      characterRefMap.set(e.id, entry);
      // Also key by lowercase name so LLM-returned characterIds (often the
      // character's name string, not its DB id) still find a match.
      characterRefMap.set(e.name.toLowerCase(), entry);
      // The moment-discover roster is built from overlay-ids (the same axis
      // the frontend UI matches against), so the LLM returns overlay-ids in
      // characterIds. Add an overlay-id key here so Phase 3c TTI ref-image
      // resolution still finds the entity entry.
      const overlayId = entityIdToOverlayId.get(e.id);
      if (overlayId) characterRefMap.set(overlayId, entry);
    }

    // -----------------------------------------------------------------------
    // Phase 3: Sections — sequentially per section: moment + prompt + TTI
    // -----------------------------------------------------------------------
    type DiscoveredMoment = {
      title: string;
      description: string;
      sceneLocationId?: string;
      momentId: string;
    };
    const accumulatedMoments: DiscoveredMoment[] = [];

    for (let i = 0; i < ctx.sections.length; i++) {
      const section = ctx.sections[i];
      const phaseProgress = 50 + Math.round(((i + 1) / ctx.sections.length) * 50);
      await helpers.updatePhase('sections', `section-${i + 1}`, phaseProgress);

      // 3a. Discover moment
      type MomentInput = {
        sectionId: string;
        sectionTitle: string;
        sectionContent: string;
        existingMoments: DiscoveredMoment[];
      };
      // The moment-job's `result_data` carries the canonical SectionMoment
      // built by `buildDiscoveredMoment` so Phase 3b/3c (and any consumer
      // reading sys_jobs_llm.result_data) see exactly the shape that landed
      // in book_data.illustration.sections[].moments[].
      type MomentResultData = {
        moment: SectionMoment | null;
        location?: SceneLocation;
      };

      const momentSchema = z.object({
        sectionId: z.string(),
        sectionTitle: z.string(),
        sectionContent: z.string(),
        existingMoments: z.array(z.object({
          title: z.string(),
          description: z.string(),
          sceneLocationId: z.string().optional(),
          momentId: z.string(),
        })),
      }) as z.ZodType<MomentInput>;

      const momentInput: MomentInput = {
        sectionId: section.id,
        sectionTitle: section.title,
        sectionContent: section.content,
        existingMoments: accumulatedMoments,
      };

      // Build the character roster expected by the UseCase. The roster IDs
      // must match the axis the frontend UI uses to render character badges
      // / names — `IllustrationCharacter.id` (overlay-id), NOT the entity
      // UUID. Falls back to `entityId` only if no overlay row exists, which
      // would already be a degenerate state for an entity-backed book.
      const characterRoster = charactersForImaging
        .filter((c): c is typeof c & { entityId: string } => !!c.entityId)
        .map((c) => ({
          id: entityIdToOverlayId.get(c.entityId) ?? c.entityId,
          name: c.name,
        }));

      const momentResult = await helpers.spawnLLMJob<MomentInput, MomentResultData>({
        useCase: MOMENT_USE_CASE,
        module: 'Export Studio',
        action: 'Moment Discover',
        endpoint: '/api/ai/illustration/illustrated-book-lite:moment',
        requestSchema: momentSchema,
        executeLLMCall: async (mIn) => {
          const r = await discoverSectionMomentUseCase.execute({
            prompt: {
              section: { title: mIn.sectionTitle, content: mIn.sectionContent },
              characters: characterRoster,
              storyTitle: ctx.storyTitle,
              existingMoments: mIn.existingMoments.map((m) => ({
                title: m.title,
                description: m.description,
              })),
              sectionIndex: i,
            },
            bookLanguage: ctx.bookLanguage,
            model: momentModel,
            reasoningEffort: LITE_NO_REASONING,
          });
          if (!r.moment) {
            throw new Error(
              `discoverSectionMoment returned null moment for section "${mIn.sectionTitle}" — LLM parse error`,
            );
          }
          // Lite pipeline does not pass `previousSections` to keep payloads
          // slim — refMoments stay unresolved (and are dropped by the helper).
          const { moment, location } = buildDiscoveredMoment(r);
          return llmResult<MomentResultData>(
            { moment, ...(location && { location }) },
            r as unknown as Record<string, number | string | undefined>,
            momentModel,
          );
        },
        domainPersistence: async (result) => {
          const d = result.data as MomentResultData;
          return { moment: d.moment, ...(d.location && { location: d.location }) };
        },
      }, momentInput);

      // The orchestrator's executeLLMCall throws on null moment, so by here
      // momentResult.moment is guaranteed non-null — narrow for the rest of
      // the loop body without a redundant runtime check.
      if (!momentResult.moment) {
        throw new Error(
          `discoverSectionMoment job returned null moment for section "${section.title}"`,
        );
      }
      const discoveredMoment = momentResult.moment;
      const discoveredLocation = (momentResult as MomentResultData).location;

      accumulatedMoments.push({
        title: discoveredMoment.title,
        description: discoveredMoment.description,
        sceneLocationId: discoveredMoment.sceneLocationId,
        momentId: discoveredMoment.id,
      });

      await persistDiscoveredMoment(supabase, {
        bookId: input.bookId,
        sectionId: section.id,
        moment: discoveredMoment,
        location: discoveredLocation,
      });

      // 3b. Generate moment image prompt
      type MomentPromptInput = { momentDescription: string; bookLanguage: 'de' | 'en' };
      type MomentPromptResult = { prompt: string };

      const momentPromptSchema = z.object({
        momentDescription: z.string(),
        bookLanguage: z.enum(['de', 'en']),
      }) as z.ZodType<MomentPromptInput>;

      const mpInput: MomentPromptInput = {
        momentDescription: discoveredMoment.description,
        bookLanguage: ctx.bookLanguage,
      };

      // Resolve the moment's characterIds (names or entity-ids) back to
      // visual descriptions so the prompt UseCase can build a multi-character
      // raw-mode prompt. Characters not matched are silently dropped.
      const momentCharacters = (discoveredMoment.characterIds ?? [])
        .map((idOrName) => {
          const match = charactersForImaging.find(
            (c) => c.entityId === idOrName || c.name === idOrName,
          );
          if (!match) return null;
          return {
            name: match.name,
            visualDescription: match.appearance ?? match.description ?? '',
          };
        })
        .filter((c): c is { name: string; visualDescription: string } => c !== null);

      const momentPromptResult = await helpers.spawnLLMJob<MomentPromptInput, MomentPromptResult>({
        useCase: MOMENT_PROMPT_USE_CASE,
        module: 'Export Studio',
        action: 'Moment Prompt Generate',
        endpoint: '/api/ai/illustration/illustrated-book-lite:moment-prompt',
        requestSchema: momentPromptSchema,
        executeLLMCall: async (mpi) => {
          const r = await generateMomentImagePromptUseCase.execute({
            prompt: {
              momentDescription: mpi.momentDescription,
              characters: momentCharacters,
              visualElements: discoveredMoment.visualElements ?? [],
              mood: discoveredMoment.mood ?? 'neutral',
              storyTitle: ctx.storyTitle,
            },
            bookLanguage: mpi.bookLanguage,
            model: momentPromptModel,
            reasoningEffort: LITE_NO_REASONING,
          });
          return llmResult<MomentPromptResult>(
            { prompt: r.prompt },
            r as unknown as Record<string, number | string | undefined>,
            momentPromptModel,
          );
        },
        domainPersistence: async (result) => ({ prompt: (result.data as MomentPromptResult).prompt }),
      }, mpInput);

      // Resolve the moment's character IDs/names back to full reference
      // entries (with storagePath) — these become Raw-Mode reference images
      // for the section-image TTI call, ensuring characters look the same
      // as in their portraits. Defensively de-duplicate by entityId in case
      // an LLM returned both id and name for the same character.
      const seenEntityIds = new Set<string>();
      const sectionCharacterRefs: Array<{ id: string; name: string; description: string; storagePath: string }> = [];
      for (const idOrName of discoveredMoment.characterIds ?? []) {
        const entry = characterRefMap.get(idOrName) ?? characterRefMap.get(idOrName.toLowerCase());
        if (!entry || seenEntityIds.has(entry.id)) continue;
        seenEntityIds.add(entry.id);
        sectionCharacterRefs.push(entry);
      }

      // 3c. TTI via Export-Child for section image
      await helpers.spawnExportJob(
        {
          exportType: 'section-image',
          estimatedCredits: TTI_WORST_CASE_CREDITS,
          bookId: input.bookId,
          sectionId: section.id,
          initialMetadata: { momentId: discoveredMoment.id, sectionId: section.id } as Json,
        },
        async (jobId, runUserId) => {
          await processSectionImageJob(
            jobId,
            runUserId,
            {
              bookId: input.bookId,
              sectionId: section.id,
              section: {
                chapterIndex: i,
                title: section.title,
                content: section.content,
                wordCount: section.content.split(/\s+/).length,
              } as never,
              sectionIndex: i,
              totalSections: ctx.sections.length,
              storyTitle: ctx.storyTitle,
              momentId: discoveredMoment.id,
              momentDescription: discoveredMoment.description,
              characterReferences: sectionCharacterRefs,
              optimizedPrompt: momentPromptResult.prompt,
              styleReferenceIds: [input.styleId],
            },
            { bookTitle: ctx.storyTitle } as never,
          );
        },
      );
    }

    await helpers.updatePhase('done', undefined, 100);

    logger.info('Lite pipeline completed', {
      context: LOG_CTX,
      metadata: { pipelineId, characters: charactersForImaging.length, sections: ctx.sections.length },
    });
  };

// ============================================================================
// ORCHESTRATOR
// ============================================================================

export const illustratedBookLitePipelineOrchestrator = new PipelineJobOrchestrator<IllustratedBookLiteInput>({
  kind: 'illustrated-book-lite',
  endpoint: '/api/ai/illustration/illustrated-book-lite/initiate',
  requestSchema: illustratedBookLiteInputSchema,
  estimateCredits: estimateIllustratedBookLiteCredits,
  executePipeline: executeIllustratedBookLitePipeline,
});
