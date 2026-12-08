/**
 * POST /api/whiteboard/rename-entity/initiate (R42 / Block C)
 *
 * Renames a whiteboard-story entity (book title, main/supporting character,
 * setting) across the book's concept and all generated sections atomically.
 *
 * Routed through the LLMJobOrchestrator pipeline (atomic credit reservation
 * + Realtime status). Domain logic lives in
 * `lib/services/whiteboard/renameEntity.service.ts`; this route only owns
 * the route-level config + the two LLM-Job factory closures.
 *
 * Strategy (in the service):
 * - Name fields are replaced deterministically by string match (no LLM).
 * - Prose fields are bundled into a single LLM call that rewrites every
 *   value consistently — including German/English inflections.
 * - All DB writes (cnt_books + cnt_book_sections) run through the
 *   `rename_whiteboard_entity` RPC inside one transaction → rollback on
 *   partial failure.
 *
 * NOT IN SCOPE: cnt_books.translations, cnt_book_sections.translations,
 * generated TTS audio, or illustration prompts. Those artefacts may
 * contain the old name until re-generated.
 */

import { createLLMJobRoute } from '@/lib/api/llm-job-route.factory';
import { renameEntityRequestSchema } from '@/lib/api/schemas/whiteboard.schemas';
import { renameEntityUseCase } from '@/usecases/ai-usecases/whiteboard/rename-entity.usecase';
import { type UseCase } from '@/shared/config/usecase.config';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import {
  loadBookSnapshot,
  validateOldName,
  collectProseFields,
  applyRename,
  type RenameEntityInput,
} from '@/lib/services/whiteboard/renameEntity.service';
import type { Locale } from '@/lib/ai/schemas/types';
import type { WhiteboardStoryConcept } from '@/shared/types/whiteboard-story.types';

const USE_CASE: UseCase = 'whiteboard-rename-entity';

interface Result {
  updatedConcept?: Partial<WhiteboardStoryConcept>;
  bookTitle: string | null;
  sectionsUpdated: number;
  model: string;
  /** Internal — passed from executeLLMCall to domainPersistence. */
  rewritten: Record<string, string>;
}

export const POST = createLLMJobRoute<RenameEntityInput, Result>({
  useCase: USE_CASE,
  module: 'Whiteboard',
  action: 'Story Entity Rename',
  endpoint: '/api/whiteboard/rename-entity/initiate',
  requestSchema: renameEntityRequestSchema,

  // Step A — LLM call.
  // Loads book + sections, validates oldName, builds the prose bundle,
  // and runs the rename UseCase. If no prose exists, the LLM call is
  // skipped (zero credits, refunded reservation).
  executeLLMCall: async (input, _jobId, userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();
    const snapshot = await loadBookSnapshot(serviceClient, input.bookId, userId);

    const isCharacterRename =
      input.entityType === 'mainCharacter' || input.entityType === 'supportingCharacter';
    if (!isCharacterRename && !snapshot.concept) {
      throw new Error('Book is not a whiteboard story (no concept found)');
    }

    validateOldName(input, snapshot.concept, snapshot.book.title);

    const proseFields = collectProseFields(snapshot.concept, snapshot.sections, input.entityType);
    const effectiveModel = input.model || (await resolveModelForUseCase(USE_CASE, undefined));
    const bookLanguage: Locale =
      ((snapshot.bookData.book as { language?: string } | undefined)?.language === 'en' ? 'en' : 'de') as Locale;

    if (Object.keys(proseFields).length === 0) {
      // No prose to rewrite — return zero-cost shell so the orchestrator
      // refunds the reservation.
      return {
        data: {
          updatedConcept: undefined,
          bookTitle: snapshot.book.title,
          sectionsUpdated: snapshot.sections.length,
          model: effectiveModel,
          rewritten: {},
        },
        model: effectiveModel,
        provider: 'unknown',
        inputTokens: 0,
        outputTokens: 0,
        costDollars: 0,
      };
    }

    const llmResult = await renameEntityUseCase.execute({
      prompt: {
        oldName: input.oldName,
        newName: input.newName,
        entityType: input.entityType,
        proseFields,
      },
      bookLanguage,
      model: effectiveModel,
    });

    const rAny = llmResult as typeof llmResult & {
      provider?: string;
      reasoningTokens?: number;
      cacheReadTokens?: number;
      costDollars?: number;
    };

    return {
      data: {
        updatedConcept: undefined,
        bookTitle: snapshot.book.title,
        sectionsUpdated: snapshot.sections.length,
        model: effectiveModel,
        rewritten: llmResult.proseFields,
      },
      model: llmResult.model,
      provider: rAny.provider ?? 'unknown',
      inputTokens: llmResult.inputTokens ?? 0,
      outputTokens: llmResult.outputTokens ?? 0,
      reasoningTokens: rAny.reasoningTokens,
      cacheReadTokens: rAny.cacheReadTokens,
      costDollars: rAny.costDollars ?? 0,
    };
  },

  // Step B — Domain persistence.
  // Re-reads the snapshot (atomic at write-time), applies the rewrites,
  // runs the rename_whiteboard_entity RPC, and syncs cnt_entities for
  // character renames.
  domainPersistence: async (result, input, userId) => {
    const { createJobServiceClient } = await import('@/lib/services/jobs/serviceClient');
    const serviceClient = createJobServiceClient();
    const snapshot = await loadBookSnapshot(serviceClient, input.bookId, userId);

    const applied = await applyRename(serviceClient, input, userId, snapshot, result.data.rewritten);

    return {
      updatedConcept: applied.updatedConcept,
      bookTitle: applied.bookTitle,
      sectionsUpdated: applied.sectionsUpdated,
      model: result.data.model,
      rewritten: {}, // strip — large payload, not needed by the client
    };
  },
});
