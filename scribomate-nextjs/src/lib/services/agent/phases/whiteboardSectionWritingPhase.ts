/**
 * Whiteboard Section Writing Phase
 *
 * Generates full section prose directly from the whiteboard story concept.
 * Uses the simpler whiteboard flow (direct generation) instead of the
 * Book Creator's 5-step pipeline (beats → draft → critique → rewrite → summary).
 *
 * Each section is generated sequentially with context from previous sections
 * for narrative continuity.
 *
 * @since AI Agent v1.0 (Story 7: Whiteboard Story Mode)
 * @modified Shared Persistence Layer — uses BookSectionRepository + BookDataRepository
 */

import type { AgentPipelineState, AgentConfig } from '../agent.types';
import { createExportServiceClient } from '@/lib/services/exports/ExportJobOrchestrator';
import { runAgentLLMCall } from './helpers/agentQuotaTracking';
import { generateWhiteboardStorySectionUseCase } from '@/usecases/ai-usecases/whiteboard/generate-story-section.usecase';
import type { WhiteboardStoryConcept, GeneratedWhiteboardSection } from '@/shared/types/whiteboard-story.types';
import { logger } from '@/lib/logging';
import { resolveUseCaseOverrides } from '../shared/resolveUseCaseOverrides';
import { createBookSectionRepository } from '@/repositories/book-section.repository';
import { createBookDataRepository } from '@/repositories/book-data.repository';
import { updateAgentSubPhase } from '../shared/pipelineJobHelpers';
import { loadBookCharacterDetails, type CharacterDetail } from '@/lib/voice/characterDetailsLoader';

/**
 * Whiteboard Section Writing Phase — direct section generation.
 */
export async function whiteboardSectionWritingPhase(
  state: AgentPipelineState,
  config: AgentConfig
): Promise<Record<string, unknown>> {
  const bookId = state.bookId!;
  const supabase = createExportServiceClient();
  const sectionRepo = createBookSectionRepository(supabase);
  const bookDataRepo = createBookDataRepository(supabase);

  // Load concept from book_data
  const { bookData } = await bookDataRepo.readBookData(bookId);
  const bookMeta = (bookData.book ?? {}) as Record<string, unknown>;
  const whiteboardStoryConfig = bookMeta.whiteboardStoryConfig as
    | { concept: WhiteboardStoryConcept }
    | undefined;

  const concept = whiteboardStoryConfig?.concept;
  if (!concept) {
    throw new Error('No whiteboard concept found in book_data — whiteboardStoryPhase must run first');
  }

  // R39: load canonical character data from cnt_entities, pass directly to
  // the section UseCase — no reshape, no concept mutation.
  let entityCharacters: CharacterDetail[] = [];
  try {
    entityCharacters = await loadBookCharacterDetails(bookId, supabase);
  } catch (err) {
    logger.warn('[Agent][section-writing] Character load failed, continuing with empty cast', {
      context: 'agent',
      error: err instanceof Error ? err.message : String(err),
      metadata: { bookId },
    });
  }

  logger.info(
    `[Agent][section-writing] Writing ${concept.sections.length} sections (whiteboard-story mode)`,
    { context: 'agent' }
  );

  const generatedSections: GeneratedWhiteboardSection[] = [];
  let totalWordCount = 0;

  for (const [index, sectionOutline] of concept.sections.entries()) {
    await updateAgentSubPhase(
      state,
      'section-writing',
      'writing-sections',
      Math.round(((index + 1) / concept.sections.length) * 50) + 50,
    );

    logger.info(
      `[Agent][section-writing] Section ${index + 1}/${concept.sections.length}: "${sectionOutline.title}"`,
      { context: 'agent' }
    );

    const sectionOverrides = await resolveUseCaseOverrides(config, 'generate-whiteboard-story-section');
    const sectionResult = await runAgentLLMCall(
      state,
      {
        useCase: 'generate-whiteboard-story-section',
        operationKey: 'whiteboard-story/generate-section',
        module: 'Whiteboard',
        action: 'Story Section Create',
        model: sectionOverrides.model,
      },
      () =>
        generateWhiteboardStorySectionUseCase.execute({
          prompt: {
            concept,
            characters: entityCharacters,
            sectionIndex: index,
            previousSections: generatedSections,
            bookType: config.bookType,
            sectionDensity: config.sectionDensity,
            targetAgeGroup: config.targetAgeGroup,
            dialogDensity: config.dialogDensity,
          },
          bookLanguage: config.language,
          ...sectionOverrides,
        }),
    );

    generatedSections.push(sectionResult.section);
    totalWordCount += sectionResult.section.wordCount;

    logger.info(
      `[Agent][section-writing] Section ${index + 1} done — ${sectionResult.section.wordCount} words`,
      { context: 'agent' }
    );
  }

  // Delete any existing sections (from previous failed run)
  await sectionRepo.deleteByBookId(bookId);

  // Save all sections via repository
  await sectionRepo.createManyWithContent(
    generatedSections.map((section, index) => ({
      bookId,
      sectionOrder: index,
      name: section.title,
      description: concept.sections[index]?.outline,
      selectedDraft: {
        id: `ws-draft-${index}`,
        title: section.title,
        content: section.content,
        approach: 'whiteboard-story-direct',
        generatedAt: new Date().toISOString(),
      },
      currentStep: 'summary' as const,
      status: 'finalized' as const,
      wordCount: section.wordCount,
    }))
  );

  logger.info(
    `[Agent][section-writing] All sections written — ${generatedSections.length} sections, ${totalWordCount} words`,
    { context: 'agent' }
  );

  return {
    sectionsWritten: generatedSections.length,
    totalWordCount,
  };
}
