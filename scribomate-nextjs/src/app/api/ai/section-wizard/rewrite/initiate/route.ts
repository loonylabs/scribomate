/**
 * POST /api/ai/section-wizard/rewrite/initiate (R42 / lj06)
 */

import { createSectionWizardInitiateRoute } from '@/lib/api/section-wizard-route.factory';
import { sectionWizardRewriteSchema } from '@/lib/api/schemas/ai.schema';
import { createSectionRewriteUseCase } from '@/usecases/ai-usecases/book-section-creator/create-section-rewrite.usecase';

export const POST = createSectionWizardInitiateRoute({
  routeName: 'rewrite',
  bodySchema: sectionWizardRewriteSchema,
  actionName: 'generate-rewrite',
  useCase: createSectionRewriteUseCase,

  getUseCaseParams: (body) => ({
    prompt: body.sectionContext || {},
    draft: body.draft,
    userPrompt: body.userPrompt,
    styleGuide: body.styleGuide,
    selectedCategory: body.selectedCategory,
    sections: body.sections,
    currentSectionIndex: body.currentSectionIndex,
    characters: body.characters,
    bookSections: body.bookSections,
  }),

  getResponseData: (result) => ({
    draft: result.draft,
    metadata: result.metadata,
  }),
  module: 'Section Creator',
  action: 'Section Rewrite Create',
});
