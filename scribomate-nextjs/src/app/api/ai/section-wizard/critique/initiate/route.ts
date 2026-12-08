/**
 * POST /api/ai/section-wizard/critique/initiate (R42 / lj06)
 */

import { createSectionWizardInitiateRoute } from '@/lib/api/section-wizard-route.factory';
import { sectionWizardCritiqueSchema } from '@/lib/api/schemas/ai.schema';
import { createSectionCritiqueUseCase } from '@/usecases/ai-usecases/book-section-creator/create-section-critique.usecase';

export const POST = createSectionWizardInitiateRoute({
  routeName: 'critique',
  bodySchema: sectionWizardCritiqueSchema,
  actionName: 'generate-critique',
  useCase: createSectionCritiqueUseCase,

  getUseCaseParams: (body) => ({
    prompt: body.sectionContext || {},
    draft: body.draft,
    userPrompt: body.userPrompt,
    styleGuide: body.styleGuide,
    sections: body.sections,
    currentSectionIndex: body.currentSectionIndex,
    characters: body.characters,
    bookSections: body.bookSections,
  }),

  getResponseData: (result) => ({
    categories: result.categories,
    draftId: result.draftId,
    metadata: result.metadata,
  }),
  module: 'Section Creator',
  action: 'Section Critique Create',
});
