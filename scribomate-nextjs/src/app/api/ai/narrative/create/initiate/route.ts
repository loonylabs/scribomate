/**
 * POST /api/ai/narrative/create/initiate (R42 / lj05)
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createNarrativeUseCase } from '@/usecases/ai-usecases/book-creator';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'narrative',
  useCase: createNarrativeUseCase,
  actionName: 'generate-narrative',
  resultKey: 'narratives',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'Narrative Create',
});
