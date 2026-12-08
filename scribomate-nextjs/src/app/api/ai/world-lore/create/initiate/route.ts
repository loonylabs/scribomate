/**
 * POST /api/ai/world-lore/create/initiate (R42 / lj05)
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { generateWorldLoreUseCase } from '@/usecases/ai-usecases/world-lore';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'world-lore',
  useCase: generateWorldLoreUseCase,
  actionName: 'generate-world-lore',
  resultKey: 'worldLore',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'World Lore Create',
});
