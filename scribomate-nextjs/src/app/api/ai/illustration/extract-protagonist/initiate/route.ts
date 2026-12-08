/**
 * POST /api/ai/illustration/extract-protagonist/initiate (R42 / lj06)
 */

import { createIllustrationInitiateRoute } from '@/lib/api/illustration-route.factory';
import { extractCharactersUnifiedUseCase } from '@/usecases/ai-usecases/illustration';
import {
  extractCharactersUnifiedRequestSchema,
  type ExtractCharactersUnifiedRequestBody,
} from '@/lib/api/schemas/illustration.schemas';
import type { ExtractCharactersUnifiedInput } from '@/shared/types/tti.usecase.types';

export const POST = createIllustrationInitiateRoute<
  ExtractCharactersUnifiedRequestBody,
  ExtractCharactersUnifiedInput,
  'characters'
>({
  routeName: 'extract-protagonist',
  useCase: extractCharactersUnifiedUseCase,
  actionName: 'illustration-extract-characters',
  resultKey: 'characters',
  bodySchema: extractCharactersUnifiedRequestSchema,
  buildPrompt: (body) => ({
    storyTitle: body.storyTitle,
    premise: body.premise || '',
    sections: body.sections,
    mainCharacter: body.mainCharacter,
    existingCharacters: body.existingCharacters,
    conversationContext: body.conversationContext,
    childName: body.childName,
    childAge: body.childAge,
  }),
  module: 'Export Studio',
  action: 'Protagonist Extract',
});
