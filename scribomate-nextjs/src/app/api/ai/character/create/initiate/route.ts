/**
 * POST /api/ai/character/create/initiate (R42 / lj05)
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createCharacterUseCase } from '@/usecases/ai-usecases/book-creator';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'character',
  useCase: createCharacterUseCase,
  actionName: 'generate-character',
  resultKey: 'characters',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'Character Create',
});
