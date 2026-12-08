/**
 * POST /api/ai/book-title/create/initiate (R42 / lj05)
 *
 * Initiate-variant routed through LLMJobOrchestrator.
 * See createBookCreatorInitiateRoute for the pattern.
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createBookTitleUseCase } from '@/usecases/ai-usecases/book-creator';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'book-title',
  useCase: createBookTitleUseCase,
  actionName: 'generate-title',
  resultKey: 'titles',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'Book Title Create',
});
