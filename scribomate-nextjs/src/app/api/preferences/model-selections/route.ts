/**
 * Model Selections API
 *
 * GET /api/preferences/model-selections
 * Returns all model selections for the authenticated user.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { data, error } = await supabase.from('user_preferences')
      .select('preference_key, preference_value')
      .eq('user_id', user.id)
      .eq('preference_type', 'model_selection');

    if (error) {
      logger.error('Failed to fetch model selections', {
        context: 'api/preferences/model-selections.GET',
        error: error.message,
      });
      return errors.internal('Failed to fetch preferences');
    }

    // Transform to { [useCase]: modelId } format
    const selections: Record<string, string> = {};
    (data || []).forEach((row: any) => {
      selections[row.preference_key] = row.preference_value;
    });

    return NextResponse.json({ selections });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Model selections error', {
      context: 'api/preferences/model-selections.GET',
      error: errorMessage,
    });
    return errors.internal();
  }
}
