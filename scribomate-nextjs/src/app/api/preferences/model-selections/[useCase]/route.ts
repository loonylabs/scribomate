/**
 * Model Selection by UseCase API
 *
 * PUT /api/preferences/model-selections/:useCase
 * Sets the model selection for a specific use case.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

// Valid use cases whitelist
const VALID_USE_CASES = [
  'generate-character',
  'generate-genre',
  'generate-setting',
  'generate-plot',
  'generate-narrative',
  'generate-audience',
  'generate-section',
  'generate-beats',
  'generate-drafts',
  'generate-critique',
  'generate-rewrite',
  'generate-summary',
  'generate-title',
  'generate-compression',
  'generate-synonyms',
  'whiteboard-chat',
  'whiteboard-decomposition',
  'whiteboard-wild-ideas',
  'whiteboard-extraction',
];

const MAX_MODEL_ID_LENGTH = 150;

type RouteContext = {
  params: Promise<{ useCase: string }>;
};

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { useCase } = await context.params;
    const body = await request.json();
    const { modelId } = body;

    // Validate useCase
    if (!VALID_USE_CASES.includes(useCase)) {
      logger.warn('Invalid useCase attempted', {
        context: 'api/preferences/model-selections/[useCase].PUT',
        metadata: { useCase },
      });
      return errors.validation('Invalid use case');
    }

    // Validate modelId
    if (
      typeof modelId !== 'string' ||
      modelId.length === 0 ||
      modelId.length > MAX_MODEL_ID_LENGTH
    ) {
      return errors.validation('Invalid or missing modelId');
    }

    const { error } = await supabase.from('user_preferences').upsert(
      {
        user_id: user.id,
        preference_type: 'model_selection',
        preference_key: useCase,
        preference_value: modelId,
      },
      {
        onConflict: 'user_id,preference_type,preference_key',
      }
    );

    if (error) {
      logger.error('Failed to save model selection', {
        context: 'api/preferences/model-selections/[useCase].PUT',
        error: error.message,
      });
      return errors.internal('Failed to save preference');
    }

    logger.info('Model selection saved', {
      context: 'api/preferences/model-selections/[useCase].PUT',
      metadata: { userId: user.id, useCase, modelId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Model selection error', {
      context: 'api/preferences/model-selections/[useCase].PUT',
      error: errorMessage,
    });
    return errors.internal();
  }
}
