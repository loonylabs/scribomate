/**
 * Character Extraction Pipeline Orchestrator
 *
 * Two-step pipeline that runs in the Export-Studio when the user clicks
 * "Extract Characters" / "Advanced":
 *
 *   1. Visual-extract — `extractCharactersUnifiedUseCase` produces visual
 *      descriptions for the FULL cast (incl. characters the section writer
 *      invented post-concept). Existing identity fields are protected
 *      against gender-flip via the EXISTING-CHARACTERS prompt block (see
 *      `extract-characters-unified.prompts.ts`).
 *   2. Persona-Refine Pass-2 — `extractCharacterPersonaPass2UseCase` covers
 *      the same cast with persona data. New characters get full persona;
 *      existing characters get refined `description` + `speakingStyle` and
 *      union-added traits.
 *
 * Why a pipeline (not two sequential frontend calls):
 *   - Pre-flight reservation covers BOTH worst-cases — no mid-pipeline abort
 *     due to running out of credits between phases.
 *   - Browser-close-resilience: worker keeps running on the server until the
 *     container restarts (lj01 stuck-job-cron handles container restarts).
 *   - Single `sys_jobs_pipeline` row gives the frontend a stable resume key.
 */

import { z } from 'zod';
import { PipelineJobOrchestrator } from '../PipelineJobOrchestrator';
import { calculateWorstCaseCredits } from '../creditReservation';
import {
  extractCharactersUnifiedRequestSchema,
  type ExtractCharactersUnifiedRequestBody,
} from '@/lib/api/schemas/illustration.schemas';
import { extractCharactersUnifiedUseCase } from '@/usecases/ai-usecases/illustration';
import type { ExtractedCharacter } from '@/usecases/ai-usecases/illustration/ExtractCharactersUnifiedUseCase';
import { extractCharacterPersonaPass2UseCase } from '@/usecases/ai-usecases/character/extract-character-persona-pass2.usecase';
import type {
  PersonaPass2ExistingCharacter,
  PersonaPass2UnifiedCharacter,
} from '@/usecases/ai-usecases/character/extract-character-persona-pass2.usecase';
import { persistVisualExtraction } from './helpers/extractCharactersVisualPersistence';
import { enrichWithExistingCharacters } from './helpers/extractCharactersEnrichBody';
import { upsertCharacterPersonaData } from '@/lib/services/entities/upsertCharacterDomain';
import { coerceGender } from '@/lib/api/schemas/entity.schemas';
import { loadBookCharacterDetails } from '@/lib/voice/characterDetailsLoader';
import { resolveTemperature } from '@/lib/api/temperature';

import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { logger } from '@/lib/logging';
import type { IllustrationCharacter } from '@/shared/types/tti.character.types';
import type { ExtractCharacterPersonaLLMOutput } from '@/lib/api/schemas/character.schemas';

type Input = z.infer<typeof extractCharactersUnifiedRequestSchema>;

interface VisualPhaseResult {
  characters: IllustrationCharacter[];
  /** Full LLM extract — used by Pass-2 to drive its UNIFIED CAST list. */
  extracted: ExtractedCharacter[];
}

interface PersonaPhaseResult {
  upsertedCount: number;
  parsed: ExtractCharacterPersonaLLMOutput;
}

const VISUAL_USE_CASE = 'illustration-extract-characters';
const PERSONA_USE_CASE = 'extract-character-persona-pass2';

export const characterExtractionPipelineOrchestrator =
  new PipelineJobOrchestrator<Input>({
    kind: 'character-extraction',
    endpoint: '/api/ai/illustration/extract-characters/pipeline/initiate',
    requestSchema: extractCharactersUnifiedRequestSchema,

    estimateCredits: async (input) => {
      const visualCost = await calculateWorstCaseCredits(VISUAL_USE_CASE, input.model);
      // Persona Pass-2 uses its own default model — independent of the
      // visual-extract model the user picked.
      const personaCost = await calculateWorstCaseCredits(PERSONA_USE_CASE, undefined);
      return visualCost + personaCost;
    },

    executePipeline: async (pipelineId, input, userId, helpers) => {
      const visualModel = input.model ?? (await resolveModelForUseCase(VISUAL_USE_CASE, undefined));
      const personaModel = (await resolveModelForUseCase(PERSONA_USE_CASE, undefined));

      logger.info('[CharacterExtractionPipeline] Starting', {
        context: 'CharacterExtractionPipeline',
        metadata: {
          pipelineId,
          userId,
          bookId: input.bookId,
          visualModel,
          personaModel,
          mode: input.mode,
          source: input.source,
        },
      });

      // ---------------------------------------------------------------------
      // Phase 1: Visual-extract (illustration-extract-characters)
      // ---------------------------------------------------------------------
      await helpers.updatePhase('visual', undefined, 5);

      const visualResult = await helpers.spawnLLMJob<
        ExtractCharactersUnifiedRequestBody,
        VisualPhaseResult
      >({
        useCase: VISUAL_USE_CASE,
        module: 'Export Studio',
        action: 'Characters Extract',
        endpoint: '/api/ai/illustration/extract-characters/pipeline/initiate:visual',
        requestSchema: extractCharactersUnifiedRequestSchema,

        executeLLMCall: async (childInput) => {
          const sc = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
          const temperature = await resolveTemperature(sc, visualModel, childInput.temperaturePreset);

          // Enrich the body with existing characters from cnt_entities so
          // the LLM matches by exact name + identity (regression-guard
          // against the gender-flip bug).
          const enriched = await enrichWithExistingCharacters(
            childInput,
            loadBookCharacterDetails,
            sc,
          );
          const enrichedExisting = enriched.existingCharacters;

          const useCaseResult = await extractCharactersUnifiedUseCase.execute({
            prompt: {
              storyTitle: childInput.storyTitle,
              premise: childInput.premise || '',
              sections: childInput.sections,
              mainCharacter: childInput.mainCharacter,
              supportingCharacters: childInput.supportingCharacters,
              existingCharacters: enrichedExisting,
              conversationContext: childInput.conversationContext,
              childName: childInput.childName,
              childAge: childInput.childAge,
            },
            model: visualModel,
            temperature,
            reasoningEffort: childInput.reasoningEffort,
            bookId: childInput.bookId,
            bookLanguage: childInput.bookLanguage,
            mode: childInput.mode,
            source: childInput.source,
          });

          const r = useCaseResult as typeof useCaseResult & {
            provider?: string;
            reasoningTokens?: number;
            cacheReadTokens?: number;
            costDollars?: number;
          };

          return {
            data: {
              characters: [] as IllustrationCharacter[], // overridden by domainPersistence
              extracted: useCaseResult.characters,
            },
            model: useCaseResult.model || visualModel,
            provider: r.provider ?? 'unknown',
            inputTokens: useCaseResult.inputTokens ?? 0,
            outputTokens: useCaseResult.outputTokens ?? 0,
            reasoningTokens: r.reasoningTokens,
            cacheReadTokens: r.cacheReadTokens,
            costDollars: r.costDollars ?? 0,
          };
        },

        domainPersistence: async (result, childInput, runUserId, supabase) => {
          // Run the shared visual-persistence helper. Returns slim overlays
          // for the frontend + side-effect-writes to cnt_entities.
          const { result: rewritten, extracted } = await persistVisualExtraction(
            { characters: (result.data as VisualPhaseResult).extracted },
            childInput,
            runUserId,
            supabase,
          );
          return {
            characters: (rewritten.characters ?? []) as IllustrationCharacter[],
            extracted,
          };
        },
      }, input);

      logger.info('[CharacterExtractionPipeline] visual phase complete', {
        context: 'CharacterExtractionPipeline',
        metadata: {
          pipelineId,
          extractedCount: visualResult.extracted.length,
          slimCount: visualResult.characters.length,
        },
      });

      // ---------------------------------------------------------------------
      // Phase 2: Persona-Refine Pass-2
      // ---------------------------------------------------------------------
      await helpers.updatePhase('persona', undefined, 55);

      // Reload the canonical roster from cnt_entities — Visual-phase has
      // just run, so this snapshot includes brand-new characters with
      // their freshly-persisted Visual data + identity, plus the
      // existing Pass-1 persona for characters that had it.
      const sc = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
      const rosterDetails = input.bookId
        ? await loadBookCharacterDetails(input.bookId, sc)
        : [];

      const unifiedCharacters: PersonaPass2UnifiedCharacter[] = rosterDetails.map((r) => ({
        name: r.name,
        gender: r.gender,
        species: r.species,
      }));

      const existingCharactersWithPersona: PersonaPass2ExistingCharacter[] = rosterDetails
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

      const personaResult = await helpers.spawnLLMJob<
        Input,
        PersonaPhaseResult
      >({
        useCase: PERSONA_USE_CASE,
        module: 'Export Studio',
        action: 'Character Persona Extract',
        endpoint: '/api/ai/illustration/extract-characters/pipeline/initiate:persona',
        requestSchema: extractCharactersUnifiedRequestSchema,

        executeLLMCall: async (childInput) => {
          const inner = (await import('@/lib/services/jobs/serviceClient')).createJobServiceClient();
          const temperature = await resolveTemperature(inner, personaModel, childInput.temperaturePreset);

          const result = await extractCharacterPersonaPass2UseCase.execute({
            prompt: '',
            promptInput: {
              storyTitle: childInput.storyTitle,
              premise: childInput.premise,
              sections: childInput.sections,
              unifiedCharacters,
              existingCharactersWithPersona,
            },
            model: personaModel,
            temperature,
            reasoningEffort: childInput.reasoningEffort,
            bookLanguage: childInput.bookLanguage,
          });

          const r = result as typeof result & {
            provider?: string;
            reasoningTokens?: number;
            cacheReadTokens?: number;
            costDollars?: number;
          };

          return {
            data: {
              upsertedCount: 0,
              parsed: result.parsed,
            },
            model: result.model || personaModel,
            provider: r.provider ?? 'unknown',
            inputTokens: result.inputTokens ?? 0,
            outputTokens: result.outputTokens ?? 0,
            reasoningTokens: r.reasoningTokens,
            cacheReadTokens: r.cacheReadTokens,
            costDollars: r.costDollars ?? 0,
          };
        },

        domainPersistence: async (result, childInput, runUserId, supabase) => {
          const data = result.data as PersonaPhaseResult;
          const characters = data.parsed.characters ?? [];
          if (characters.length === 0 || !childInput.bookId) {
            return { upsertedCount: 0, parsed: data.parsed };
          }

          // Pre-load entities once; passed into every upsert call.
          const { EntityRepository } = await import('@/repositories/entity.repository');
          const { ensureBookHasWorld } = await import('@/lib/services/entities/ensureBookHasWorld');
          const { worldId } = await ensureBookHasWorld({
            supabase,
            userId: runUserId,
            bookId: childInput.bookId,
            bookTitle: childInput.storyTitle,
          });
          const existingEntities = await new EntityRepository(supabase).loadByType(
            worldId,
            runUserId,
            'character',
          );

          let upsertedCount = 0;
          for (let i = 0; i < characters.length; i++) {
            const c = characters[i];
            if (!c.name) continue;

            await upsertCharacterPersonaData({
              supabase,
              userId: runUserId,
              worldId,
              bookId: childInput.bookId,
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
                age: c.age,
                role: c.role,
                isProtagonist: c.isProtagonist,
              },
              role: c.isProtagonist ? 'protagonist' : c.role,
              displayOrder: i,
              existingEntities,
            });
            upsertedCount += 1;
          }

          return { upsertedCount, parsed: data.parsed };
        },
      }, input);

      logger.info('[CharacterExtractionPipeline] persona phase complete', {
        context: 'CharacterExtractionPipeline',
        metadata: {
          pipelineId,
          bookId: input.bookId,
          upsertedCount: personaResult.upsertedCount,
        },
      });

      await helpers.updatePhase('done', undefined, 100);
    },
  });
