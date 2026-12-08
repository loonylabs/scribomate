/**
 * POST /api/ai/section/create/initiate (R42 / lj05)
 *
 * Note: section uses module='Section Creator' (not 'Book Creator').
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createSectionUseCase } from '@/usecases/ai-usecases/book-creator';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'section',
  useCase: createSectionUseCase,
  actionName: 'generate-section',
  resultKey: 'sections',
  bodySchema: bookCreatorRequestSchema,
  module: 'Section Creator',
  action: 'Section Create',
});
