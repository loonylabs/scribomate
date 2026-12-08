/**
 * POST /api/ai/section-wizard/rewrite-focused/initiate (R42 / lj06)
 */

import { createSectionWizardInitiateRoute } from '@/lib/api/section-wizard-route.factory';
import { sectionWizardRewriteFocusedSchema } from '@/lib/api/schemas/ai.schema';
import { createSectionRewriteUseCase } from '@/usecases/ai-usecases/book-section-creator/create-section-rewrite.usecase';

export const POST = createSectionWizardInitiateRoute({
  routeName: 'rewrite-focused',
  bodySchema: sectionWizardRewriteFocusedSchema,
  actionName: 'generate-rewrite',
  useCase: createSectionRewriteUseCase,

  getUseCaseParams: (body) => ({
    prompt: body.sectionContext || {},
    draft: body.draft,
    selectedCategory: body.selectedCategory,
    userPrompt: body.userPrompt,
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
