/**
 * POST /api/ai/illustration/reassign-moment-location/initiate (R42 / lj06)
 */

import { createIllustrationInitiateRoute } from '@/lib/api/illustration-route.factory';
import { reassignMomentLocationUseCase } from '@/usecases/ai-usecases/illustration';
import {
  reassignMomentLocationRequestSchema,
  type ReassignMomentLocationRequestBody,
} from '@/lib/api/schemas/illustration.schemas';
import type { ReassignMomentLocationInput } from '@/shared/types/tti.usecase.types';

export const POST = createIllustrationInitiateRoute<
  ReassignMomentLocationRequestBody,
  ReassignMomentLocationInput,
  'reassignment'
>({
  routeName: 'reassign-moment-location',
  useCase: reassignMomentLocationUseCase,
  actionName: 'illustration-reassign-moment-location',
  resultKey: 'reassignment',
  bodySchema: reassignMomentLocationRequestSchema,
  buildPrompt: (body) => ({
    moment: {
      title: body.moment.title,
      description: body.moment.description,
      cameraPerspective: body.moment.cameraPerspective,
      mood: body.moment.mood,
    },
    currentLocation: body.currentLocation,
    availableLocations: body.availableLocations,
    sectionContent: body.sectionContent,
    storyTitle: body.storyTitle,
  }),
  module: 'Export Studio',
  action: 'Location Reassign',
});
