/**
 * ToS Accept API
 *
 * POST /api/compliance/tos/accept
 * Records ToS acceptance for a user (§ 305 BGB compliance).
 * Required for registration - must be called before or during first login.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors, validateBody, successResponse } from '@/lib/api';
import { tosAcceptSchema } from '@/lib/api/schemas/compliance.schema';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';
import { termsNoticeService } from '@/lib/services/compliance/termsNotice.service';

/**
 * Extract client IP address from request
 * Handles proxies via x-forwarded-for header
 */
function getClientIp(request: NextRequest): string {
  // Try x-forwarded-for header first (common for proxies/load balancers)
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }

  // Try x-real-ip header (used by some proxies)
  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    return realIp;
  }

  // Fallback - can't determine IP in serverless environment
  return '0.0.0.0';
}

export async function POST(request: NextRequest) {
  const context = 'api/compliance/tos/accept.POST';

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !user.email) {
      return errors.unauthorized();
    }

    // Validate request body with Zod (optional body for this endpoint)
    let body = {};
    try {
      body = await request.json();
    } catch {
      // Empty body is valid for this endpoint
    }
    const validation = validateBody(body, tosAcceptSchema);

    if (!validation.success) {
      return validation.response;
    }

    const adminClient = getAdminClient();

    // Extract client IP address
    const ipAddress = getClientIp(request);
    const userAgent = request.headers.get('user-agent') || null;

    // Record ToS acceptance using database function
    const { data, error } = await adminClient.rpc('record_tos_acceptance', {
      p_user_id: user.id,
      p_email: user.email,
      p_tos_version: CURRENT_TOS_VERSION,
      p_ip_address: ipAddress ?? undefined,
      p_user_agent: userAgent ?? undefined,
      p_acceptance_method: 'checkbox',
    });

    if (error) {
      logger.error('Failed to record ToS acceptance', {
        context,
        error: typeof error === 'object' && error !== null ? JSON.stringify(error) : String(error),
        metadata: { userId: user.id, ipAddress, userAgent },
      });
      return errors.internal('Failed to record ToS acceptance');
    }

    const result = Array.isArray(data) && data.length > 0 ? data[0] : data as unknown as Record<string, unknown>;

    // Consent withdraws any running termination. Leaving the dates in place
    // would end a contract that is no longer in dispute — and the user would
    // have no way of telling until their account closed.
    await termsNoticeService.clearFor(user.id);

    logger.info('ToS acceptance recorded', {
      context,
      metadata: {
        userId: user.id,
        tosVersion: CURRENT_TOS_VERSION,
        acceptanceId: result?.acceptance_id,
      },
    });

    return successResponse({
      tosVersion: CURRENT_TOS_VERSION,
      acceptanceId: result?.acceptance_id,
      message: result?.message || 'ToS acceptance recorded',
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    logger.error('ToS acceptance error', {
      context,
      error: errorMessage,
    });

    return errors.internal();
  }
}
