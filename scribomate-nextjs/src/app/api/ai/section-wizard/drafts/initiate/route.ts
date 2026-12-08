/**
 * POST /api/ai/section-wizard/drafts/initiate (R42 / lj06)
 */

import { createSectionWizardInitiateRoute } from '@/lib/api/section-wizard-route.factory';
import { sectionWizardDraftsSchema } from '@/lib/api/schemas/ai.schema';
import { createSectionDraftsUseCase } from '@/usecases/ai-usecases/book-section-creator/create-section-drafts.usecase';

export const POST = createSectionWizardInitiateRoute({
  routeName: 'drafts',
  bodySchema: sectionWizardDraftsSchema,
  actionName: 'generate-drafts',
  useCase: createSectionDraftsUseCase,

  getUseCaseParams: (body) => ({
    prompt: body.sectionContext || {},
    beat: body.beat,
    sections: body.sections,
    currentSectionIndex: body.currentSectionIndex,
    characters: body.characters,
    bookSections: body.bookSections,
  }),

  getResponseData: (result) => ({
    draft: result.draft,
    beatId: result.beatId,
    metadata: result.metadata,
  }),
  module: 'Section Creator',
  action: 'Section Draft Create',
});
