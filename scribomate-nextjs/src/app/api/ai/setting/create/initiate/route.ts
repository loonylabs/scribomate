/**
 * POST /api/ai/setting/create/initiate (R42 / lj05)
 */

import { createBookCreatorInitiateRoute } from '@/lib/api/book-creator-route.factory';
import { bookCreatorRequestSchema } from '@/lib/api/schemas/ai.schema';
import { createSettingUseCase } from '@/usecases/ai-usecases/book-creator';

export const POST = createBookCreatorInitiateRoute({
  routeName: 'setting',
  useCase: createSettingUseCase,
  actionName: 'generate-setting',
  resultKey: 'settings',
  bodySchema: bookCreatorRequestSchema,
  module: 'Book Creator',
  action: 'Setting Create',
});
