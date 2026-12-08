/**
 * POST /api/ai/section-wizard/summary/initiate (R42 / lj06)
 */

import { createSectionWizardInitiateRoute } from '@/lib/api/section-wizard-route.factory';
import { sectionWizardSummarySchema } from '@/lib/api/schemas/ai.schema';
import { createSectionSummaryUseCase } from '@/usecases/ai-usecases/book-section-creator/create-section-summary.usecase';

export const POST = createSectionWizardInitiateRoute({
  routeName: 'summary',
  bodySchema: sectionWizardSummarySchema,
  actionName: 'generate-summary',
  useCase: createSectionSummaryUseCase,

  getUseCaseParams: (body) => ({
    prompt: body.sectionContext || {},
    sectionText: body.sectionText,
    sectionId: body.sectionId,
    sectionData: body.sectionData,
    currentSectionIndex: body.currentSectionIndex,
    sections: body.sections,
    bookSections: body.bookSections,
    characters: body.characters,
  }),

  getResponseData: (result) => ({
    summaries: result.summaries,
  }),
  module: 'Section Creator',
  action: 'Section Text Generate',
});
