/**
 * POST /api/ai/illustration/translate-protagonist/initiate (R42 / lj06)
 */

import { createIllustrationInitiateRoute } from '@/lib/api/illustration-route.factory';
import { translateProtagonistToEnglishUseCase, type TranslateCharacterInput } from '@/usecases/ai-usecases/illustration';
import {
  translateProtagonistRequestSchema,
  type TranslateProtagonistRequestBody,
} from '@/lib/api/schemas/illustration.schemas';

export const POST = createIllustrationInitiateRoute<
  TranslateProtagonistRequestBody,
  TranslateCharacterInput,
  'visualDescriptionEnglish'
>({
  routeName: 'translate-protagonist',
  useCase: translateProtagonistToEnglishUseCase,
  actionName: 'illustration-translate-protagonist',
  resultKey: 'visualDescriptionEnglish',
  bodySchema: translateProtagonistRequestSchema,
  buildPrompt: (body) => ({
    character: body.character,
    sourceLanguage: body.sourceLanguage,
  }),
  module: 'Export Studio',
  action: 'Protagonist Translate',
});
