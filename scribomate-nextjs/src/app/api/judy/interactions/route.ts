/**
 * Judy Interactions API
 *
 * POST /api/judy/interactions
 *   Creates a new interaction record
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

// POST: Create interaction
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
    const { user_id, rule_id, context } = body;

    if (!rule_id) {
      return errors.validation('Missing rule_id');
    }

    // Validate that user_id matches authenticated user (security)
    if (user_id && user_id !== user.id) {
      return errors.forbidden('Unauthorized access to other user data');
    }

    const targetUserId = user_id || user.id;

    // Note: Table may not be in generated types yet, using type assertion
    const result = await supabase
      .from('user_judy_interactions' as 'user_profiles')
      .insert({
        user_id: targetUserId,
        rule_id,
        context: context || {},
      } as any)
      .select()
      .single();

    const { data, error } = result as unknown as SupabaseResponse<JudyInteraction>;

    if (error) {
      logger.error('[judy/interactions] Failed to create interaction', {
        context: 'POST /api/judy/interactions',
        error: error.message,
        metadata: { userId: targetUserId, ruleId: rule_id },
      });
      return errors.internal('Failed to create interaction');
    }

    logger.debug('[judy/interactions] Interaction created', {
      context: 'POST /api/judy/interactions',
      metadata: {
        userId: targetUserId,
        ruleId: rule_id,
        interactionId: data?.id,
      },
    });

    return NextResponse.json(data);
  } catch (error) {
    logger.error('[judy/interactions] Internal error', {
      context: 'POST /api/judy/interactions',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
