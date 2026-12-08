/**
 * POST /api/ai/series/ideas/initiate (R42 / lj05)
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createSeriesIdeasUseCase } from '@/usecases/ai-usecases/series-manager';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'series-ideas',
  useCase: createSeriesIdeasUseCase,
  actionName: 'generate-series-ideas',
  resultKey: 'ideas',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'Series Ideas Generate',
});
