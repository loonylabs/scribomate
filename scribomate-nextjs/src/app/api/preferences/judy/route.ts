/**
 * Judy Preferences API
 *
 * GET /api/preferences/judy
 * Returns all Judy preferences for the authenticated user.
 *
 * PUT /api/preferences/judy
 * Updates a Judy preference.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';

export interface JudyPreferences {
  tipsEnabled: boolean;
}

const DEFAULT_PREFERENCES: JudyPreferences = {
  tipsEnabled: true,
};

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
      .eq('preference_type', 'judy');

    if (error) {
      logger.error('Failed to fetch judy preferences', {
        context: 'api/preferences/judy.GET',
        error: error.message,
      });
      return errors.internal('Failed to fetch preferences');
    }

    // Transform to JudyPreferences format with defaults
    const preferences: JudyPreferences = { ...DEFAULT_PREFERENCES };
    (data || []).forEach((row: { preference_key: string; preference_value: string }) => {
      if (row.preference_key === 'tips_enabled') {
        preferences.tipsEnabled = row.preference_value === 'true';
      }
    });

    return NextResponse.json({ preferences });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Judy preferences error', {
      context: 'api/preferences/judy.GET',
      error: errorMessage,
    });
    return errors.internal();
  }
}

export async function PUT(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const body = await request.json();
    const { key, value } = body as { key: string; value: boolean };

    if (!key || typeof value !== 'boolean') {
      return errors.validation('Invalid request body');
    }

    // Map frontend key to database key
    const dbKey = key === 'tipsEnabled' ? 'tips_enabled' : key;

    // Upsert preference
    const { error } = await supabase.from('user_preferences').upsert(
      {
        user_id: user.id,
        preference_type: 'judy',
        preference_key: dbKey,
        preference_value: String(value),
      },
      {
        onConflict: 'user_id,preference_type,preference_key',
      }
    );

    if (error) {
      logger.error('Failed to update judy preference', {
        context: 'api/preferences/judy.PUT',
        error: error.message,
      });
      return errors.internal('Failed to update preference');
    }

    logger.debug('Judy preference updated', { context: 'api/preferences/judy.PUT', metadata: { userId: user.id, key: dbKey, value } });

    return NextResponse.json({ success: true });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Judy preferences error', {
      context: 'api/preferences/judy.PUT',
      error: errorMessage,
    });
    return errors.internal();
  }
}
