/**
 * ToS Status API
 *
 * GET /api/compliance/tos/status
 * Checks if user has accepted the current ToS version.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';

export async function GET() {
  const context = 'api/compliance/tos/status.GET';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const adminClient = getAdminClient();

    // Check if user has accepted current ToS version
    const { data, error } = await adminClient.from('aud_tos_acceptances')
      .select('id, tos_version, accepted_at')
      .eq('user_id', user.id)
      .eq('tos_version', CURRENT_TOS_VERSION)
      .order('accepted_at', { ascending: false })
      .limit(1)
      .single();

    if (error && error.code !== 'PGRST116') {
      // PGRST116 = no rows
      logger.error('Failed to check ToS status', {
        context,
        error: error.message,
        metadata: { userId: user.id },
      });
      return errors.internal('Failed to check ToS status');
    }

    const hasAccepted = !!data;

    // A user who has not accepted may already be under notice. The dialog needs
    // to know: before notice it asks, afterwards it states a date — and it must
    // never re-ask someone whose termination is already running as though
    // nothing had happened.
    const { data: profile } = await adminClient
      .from('user_profiles')
      .select('tos_termination_effective_at, tos_termination_notified_at')
      .eq('id', user.id)
      .maybeSingle();

    const termination = profile as {
      tos_termination_effective_at: string | null;
      tos_termination_notified_at: string | null;
    } | null;

    return NextResponse.json({
      hasAccepted,
      currentVersion: CURRENT_TOS_VERSION,
      acceptedAt: data?.accepted_at || null,
      acceptanceId: data?.id || null,
      terminationEffectiveAt: termination?.tos_termination_effective_at ?? null,
      terminationNotifiedAt: termination?.tos_termination_notified_at ?? null,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('ToS status check error', {
      context,
      error: errorMessage,
    });

    return errors.internal();
  }
}
