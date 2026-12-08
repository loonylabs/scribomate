/**
 * Bulk Model Selections API
 *
 * POST /api/preferences/model-selections/bulk
 * Bulk set model selections (for migration from localStorage).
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

const MAX_BULK_ENTRIES = 100;
const MAX_MODEL_ID_LENGTH = 150;

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const { selections } = body;

    if (!selections || typeof selections !== 'object') {
      return errors.validation('selections object is required');
    }

    const entries = Object.entries(selections);
    if (entries.length > MAX_BULK_ENTRIES) {
      return errors.validation(`Too many selections (max ${MAX_BULK_ENTRIES})`);
    }

    // Validate and filter entries
    const rows = entries
      .filter(([useCase, modelId]) => {
        if (!VALID_USE_CASES.includes(useCase)) {
          logger.warn('Invalid useCase in bulk import, skipping', {
            context: 'api/preferences/model-selections/bulk.POST',
            metadata: { useCase },
          });
          return false;
        }
        if (
          typeof modelId !== 'string' ||
          modelId.length === 0 ||
          modelId.length > MAX_MODEL_ID_LENGTH
        ) {
          return false;
        }
        return true;
      })
      .map(([useCase, modelId]) => ({
        user_id: user.id,
        preference_type: 'model_selection',
        preference_key: useCase,
        preference_value: modelId as string,
      }));

    if (rows.length === 0) {
      return NextResponse.json({ success: true, count: 0 });
    }

    const { error } = await supabase.from('user_preferences')
      .upsert(rows, { onConflict: 'user_id,preference_type,preference_key' });

    if (error) {
      logger.error('Failed to bulk save model selections', {
        context: 'api/preferences/model-selections/bulk.POST',
        error: error.message,
      });
      return errors.internal('Failed to save preferences');
    }

    logger.info('Bulk model selections saved', {
      context: 'api/preferences/model-selections/bulk.POST',
      metadata: { userId: user.id, count: rows.length },
    });

    return NextResponse.json({ success: true, count: rows.length });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Bulk model selections error', {
      context: 'api/preferences/model-selections/bulk.POST',
      error: errorMessage,
    });
    return errors.internal();
  }
}
