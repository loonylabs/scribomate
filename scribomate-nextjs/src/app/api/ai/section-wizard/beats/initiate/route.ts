/**
 * POST /api/ai/section-wizard/beats/initiate (R42 / lj06)
 */

import { createSectionWizardInitiateRoute } from '@/lib/api/section-wizard-route.factory';
import { sectionWizardBeatsSchema } from '@/lib/api/schemas/ai.schema';
import { createSectionBeatsUseCase } from '@/usecases/ai-usecases/book-section-creator/create-section-beats.usecase';

export const POST = createSectionWizardInitiateRoute({
  routeName: 'beats',
  bodySchema: sectionWizardBeatsSchema,
  actionName: 'generate-beats',
  useCase: createSectionBeatsUseCase,

  getUseCaseParams: (body) => ({
    prompt: body.sectionContext || {},
    sections: body.sections,
    currentSectionIndex: body.currentSectionIndex,
    characters: body.characters,
    bookSections: body.bookSections,
  }),

  getResponseData: (result) => ({
    suggestions: result.suggestions,
    sectionIndex: result.sectionIndex,
    sectionId: result.sectionId,
  }),
  module: 'Section Creator',
  action: 'Section Beats Create',
});
