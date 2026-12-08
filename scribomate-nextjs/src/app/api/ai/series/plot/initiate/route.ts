/**
 * POST /api/ai/series/plot/initiate (R42 / lj05)
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createSeriesPlotUseCase } from '@/usecases/ai-usecases/series-manager';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'series-plot',
  useCase: createSeriesPlotUseCase,
  actionName: 'generate-series-plot',
  resultKey: 'plots',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'Series Plot Create',
});
