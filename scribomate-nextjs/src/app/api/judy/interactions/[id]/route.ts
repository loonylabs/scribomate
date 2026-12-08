/**
 * Judy Interaction Detail API
 *
 * PATCH /api/judy/interactions/[id]
 *   Updates an existing interaction (e.g., mark as dismissed)
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import type { JudyInteraction } from '@/lib/judy';

// Type for Supabase response
interface SupabaseResponse<T> {
  data: T | null;
  error: { message: string; code?: string } | null;
}

// PATCH: Update interaction
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { id } = await params;

    if (!id) {
      return errors.validation('Missing interaction id');
    }

    const body = await request.json();
    const { dismissed_at, action_taken } = body;

    // Build update object
    const updates: Record<string, unknown> = {};
    if (dismissed_at !== undefined) {
      updates.dismissed_at = dismissed_at;
    }
    if (action_taken !== undefined) {
      updates.action_taken = action_taken;
    }

    if (Object.keys(updates).length === 0) {
      return errors.validation('No updates provided');
    }

    // Update the interaction (RLS ensures user can only update their own)
    const { data, error } = await supabase
      .from('user_judy_interactions')
      .update(updates)
      .eq('id', id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return errors.notFound('Interaction');
      }
      logger.error('[judy/interactions] Failed to update interaction', {
        context: 'PATCH /api/judy/interactions/[id]',
        error: error.message,
        metadata: { interactionId: id, userId: user.id },
      });
      return errors.internal('Failed to update interaction');
    }

    logger.debug('[judy/interactions] Interaction updated', {
      context: 'PATCH /api/judy/interactions/[id]',
      metadata: { interactionId: id, updates },
    });

    return NextResponse.json(data);
  } catch (error) {
    logger.error('[judy/interactions] Internal error', {
      context: 'PATCH /api/judy/interactions/[id]',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
