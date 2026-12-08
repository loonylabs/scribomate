/**
 * POST /api/ai/style/create/initiate (R42 / lj05)
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createStyleUseCase } from '@/usecases/ai-usecases/book-creator';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'style',
  useCase: createStyleUseCase,
  actionName: 'generate-style',
  resultKey: 'styles',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'Style Create',
});
