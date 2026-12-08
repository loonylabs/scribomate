/**
 * Serving notice that the terms have changed.
 *
 * GET  /api/admin/terms-notice — who still has to be told, and who is due
 * POST /api/admin/terms-notice — send it
 *
 * Admin-triggered rather than automatic. Sending this decides the end date of
 * every affected contract; that is not something to have happen as a side effect
 * of a deployment.
 *
 * `dryRun` reports what a run would do without sending or writing anything —
 * the sensible first call, given the mail cannot be recalled.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import {
  termsNoticeService,
  TERMINATION_NOTICE_DAYS,
} from '@/lib/services/compliance/termsNotice.service';

const noticeRunSchema = z.object({
  /** Re-send to those already notified; keeps their original deadline. */
  reminder: z.boolean().optional(),
  /** Report without sending. */
  dryRun: z.boolean().optional(),
});

export async function GET() {
  const context = 'api/admin/terms-notice.GET';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const [preview, due] = await Promise.all([
      termsNoticeService.run({ dryRun: true }),
      termsNoticeService.findDueTerminations(),
    ]);

    return NextResponse.json({
      noticeDays: TERMINATION_NOTICE_DAYS,
      pendingAcceptance: preview.candidates,
      awaitingFirstNotice: preview.candidates - preview.skipped,
      alreadyNotified: preview.skipped,
      dueForTermination: due.length,
      wouldEndOn: preview.effectiveAt,
    });
  } catch (error) {
    logger.error('Failed to preview terms notice', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}

export async function POST(request: NextRequest) {
  const context = 'api/admin/terms-notice.POST';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const parsed = noticeRunSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return errors.validation(parsed.error.issues[0]?.message ?? 'Invalid request');
    }

    const result = await termsNoticeService.run(parsed.data);

    logger.info('Terms notice run triggered', {
      context,
      metadata: {
        reminder: !!parsed.data.reminder,
        dryRun: !!parsed.data.dryRun,
        sent: result.sent,
        failed: result.failed,
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    logger.error('Failed to run terms notice', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
