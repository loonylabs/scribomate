/**
 * POST /api/admin/terms-notice/terminate
 *
 * Ends the contracts whose notice period has run out.
 *
 * What it does NOT do is delete accounts. A termination ends the contract; the
 * data has its own rules, and paid credit that is still there has to be offered
 * back before anything is erased. So the run files a refund request for anyone
 * who is owed money and leaves the account standing. Deletion stays a decision,
 * with the money settled first.
 *
 * Admin-triggered and idempotent: a second run finds the same accounts and
 * files nothing new, because an open request blocks a duplicate. The same holds
 * for the notice protocol — `recordOutcome` only touches rows that have no
 * outcome yet, so a second run cannot rewrite what the first one recorded.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { termsNoticeService } from '@/lib/services/compliance/termsNotice.service';
import { refundRequestService } from '@/lib/services/billing/refundRequest.service';

const terminateSchema = z.object({
  dryRun: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  const context = 'api/admin/terms-notice/terminate.POST';

  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const parsed = terminateSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return errors.validation(parsed.error.issues[0]?.message ?? 'Invalid request');
    }

    const due = await termsNoticeService.findDueTerminations();

    if (parsed.data.dryRun) {
      return NextResponse.json({
        dryRun: true,
        due: due.length,
        users: due.map((u) => ({ userId: u.id, email: u.email })),
      });
    }

    let refundsFiled = 0;
    let nothingOwed = 0;
    const failures: Array<{ userId: string; reason: string }> = [];

    for (const profile of due) {
      if (!profile.email) {
        failures.push({ userId: profile.id, reason: 'no_email' });
        continue;
      }

      try {
        const result = await refundRequestService.create({
          userId: profile.id,
          email: profile.email,
          reason: 'tos_terminated',
          notes: 'Vertrag endet, da den geänderten AGB nicht zugestimmt wurde',
        });

        if (result.created) refundsFiled += 1;
        else nothingOwed += 1;

        // Close the protocol row: the deadline passed without consent. Recorded
        // after the refund request, so a failure filing the money never leaves
        // the record claiming the matter is settled.
        await termsNoticeService.recordOutcome(profile.id, 'terminated');
      } catch (error) {
        failures.push({
          userId: profile.id,
          reason: error instanceof Error ? error.message : 'unknown',
        });
      }
    }

    logger.info('Termination run finished', {
      context,
      metadata: { due: due.length, refundsFiled, nothingOwed, failed: failures.length },
    });

    return NextResponse.json({
      due: due.length,
      refundsFiled,
      nothingOwed,
      failures,
    });
  } catch (error) {
    logger.error('Termination run failed', {
      context,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return errors.internal();
  }
}
