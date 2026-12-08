/**
 * POST /api/ai/illustration/generate-character-prompt/initiate (R42 / lj06)
 */

import { createIllustrationInitiateRoute } from '@/lib/api/illustration-route.factory';
import { generateCharacterImagePromptUseCase } from '@/usecases/ai-usecases/illustration/GenerateCharacterImagePromptUseCase';
import {
  generateCharacterImagePromptRequestSchema,
  type GenerateCharacterImagePromptRequestBody,
} from '@/lib/api/schemas/illustration.schemas';
import type { GenerateCharacterImagePromptInput } from '@/lib/ai/prompts/illustration/generate-character-image-prompt.prompts';

export const POST = createIllustrationInitiateRoute<
  GenerateCharacterImagePromptRequestBody,
  GenerateCharacterImagePromptInput,
  'prompt'
>({
  routeName: 'generate-character-prompt',
  useCase: generateCharacterImagePromptUseCase,
  actionName: 'illustration-generate-character-prompt',
  resultKey: 'prompt',
  bodySchema: generateCharacterImagePromptRequestSchema,
  buildPrompt: (body) => ({
    characterName: body.characterName,
    visualDescription: body.visualDescription,
    details: body.details,
  }),
  module: 'Export Studio',
  action: 'Illustration Prompt Create',
});
