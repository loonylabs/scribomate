/**
 * POST /api/ai/audience/create/initiate
 *
 * Generate-audience via the LLMJobOrchestrator pattern (atomic credit
 * reservation, race-safe).
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createAudienceUseCase } from '@/usecases/ai-usecases/book-creator';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'audience',
  useCase: createAudienceUseCase,
  actionName: 'generate-audience',
  resultKey: 'audiences',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'Audience Create',
});
