/**
 * POST /api/ai/plot/create/initiate (R42 / lj05)
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createPlotUseCase } from '@/usecases/ai-usecases/book-creator';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'plot',
  useCase: createPlotUseCase,
  actionName: 'generate-plot',
  resultKey: 'plots',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'Plot Create',
});
