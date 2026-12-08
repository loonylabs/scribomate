/**
 * POST /api/ai/illustration/interpolate-prompts/initiate (R42 / lj06)
 */

import { createIllustrationInitiateRoute } from '@/lib/api/illustration-route.factory';
import { interpolatePromptsUseCase } from '@/usecases/ai-usecases/illustration';
import { interpolatePromptsRequestSchema, type InterpolatePromptsRequestBody } from '@/lib/api/schemas/illustration.schemas';
import type { InterpolatePromptsInput } from '@/lib/ai/prompts/illustration';

export const POST = createIllustrationInitiateRoute<
  InterpolatePromptsRequestBody,
  InterpolatePromptsInput,
  'prompts'
>({
  routeName: 'interpolate-prompts',
  useCase: interpolatePromptsUseCase,
  actionName: 'illustration-interpolate-prompts',
  resultKey: 'prompts',
  bodySchema: interpolatePromptsRequestSchema,
  buildPrompt: (body) => ({
    startPrompt: body.startPrompt,
    endPrompt: body.endPrompt,
    numberOfImages: body.numberOfImages,
  }),
  module: 'Export Studio',
  action: 'Prompt Interpolate',
});
