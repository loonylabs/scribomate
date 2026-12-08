/**
 * POST /api/cron/brevo-keepalive
 *
 * Monthly cron: sends one tiny mail through Brevo so the API key counts as
 * active. Brevo announced (2026-12-01) that keys are deactivated after three
 * months of inactivity; order confirmations alone are too rare to prevent that.
 *
 * What Brevo counts as "activity" was NOT verified against their docs — a real
 * send is the conservative choice, since it is the one thing that surely counts.
 *
 * The mail goes to the sender address itself (`BREVO_SENDER_EMAIL`), never to a
 * customer, so no new env var is needed. A failed send answers 502, so the
 * scheduler shows red — a dead key is exactly what this job exists to expose.
 *
 * Auth: shared `CRON_SECRET` (see verifyCronSecret). `/api/cron` is already a
 * public prefix in the proxy.
 *
 * Schedule at cron-job.org: monthly (e.g. 1st, 06:00), POST, header
 * `x-cron-secret: <CRON_SECRET>`.
 */

import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logging';
import { verifyCronSecret } from '@/lib/api/cron-auth';
import { sendTransactionalEmail } from '@/lib/email/brevo.client';

const CONTEXT = 'api/cron/brevo-keepalive.POST';

export async function POST(request: NextRequest) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const recipient = process.env.BREVO_SENDER_EMAIL;
  if (!recipient) {
    logger.error('Brevo keep-alive skipped — BREVO_SENDER_EMAIL is not set', { context: CONTEXT });
    return NextResponse.json(
      { success: false, detail: 'BREVO_SENDER_EMAIL not set' },
      { status: 500 }
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const result = await sendTransactionalEmail({
    to: { email: recipient },
    subject: `Scribomate Brevo keep-alive ${stamp}`,
    text: 'Monthly keep-alive mail so the Brevo API key stays active. No action needed.',
    html: '<p>Monthly keep-alive mail so the Brevo API key stays active. No action needed.</p>',
    tag: 'keepalive',
  });

  if (!result.ok) {
    logger.error('Brevo keep-alive send failed', {
      context: CONTEXT,
      error: result.detail,
      metadata: { reason: result.reason },
    });
    return NextResponse.json({ success: false, detail: result.detail }, { status: 502 });
  }

  return NextResponse.json({ success: true, messageId: result.messageId });
}
