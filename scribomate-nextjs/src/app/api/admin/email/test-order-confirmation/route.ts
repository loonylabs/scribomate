/**
 * Sends a sample order confirmation to the calling admin's own address.
 *
 * POST /api/admin/email/test-order-confirmation
 *
 * Uses the production template and sender, so what arrives is what a customer
 * would receive. Verifies three things at once: that Brevo accepts the message,
 * that the authenticated domain delivers, and that replies reach the inbox
 * behind info@scribomate.ai — the route a customer takes to withdraw.
 *
 * The recipient is always the caller's own address. Accepting an arbitrary one
 * would turn an admin session into a sending tool for other people's inboxes.
 */

import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { createClient } from '@/lib/supabase/server';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import { sendTransactionalEmail } from '@/lib/email/brevo.client';
import {
  buildOrderConfirmationHtml,
  buildOrderConfirmationSubject,
  buildOrderConfirmationText,
  type OrderConfirmationData,
} from '@/lib/email/templates/orderConfirmation';
import { WITHDRAWAL_CONSENT_TEXT } from '@/shared/config/withdrawal-consent';

/**
 * Mirrors a German consumer purchase of the Starter package.
 *
 * All figures are invented. The order number is deliberately not in the range
 * Lemon Squeezy issues, so a stray copy of this mail can never be mistaken for
 * a record of a real purchase.
 */
function sampleOrder(name: string | null): OrderConfirmationData {
  return {
    isTest: true,
    customerName: name,
    orderNumber: null,
    purchasedAt: new Date().toISOString(),
    packageName: 'Starter — 250.000 Credits',
    credits: 250_000,
    paidTotalCents: 999,
    paidTaxCents: 160,
    currency: 'EUR',
    // The wording a buyer accepts today, read from the shipped constant rather
    // than retyped, so the sample can never drift from what checkout stores.
    consentText: WITHDRAWAL_CONSENT_TEXT,
  };
}

export async function POST() {
  const authError = await requireAdmin();
  if (authError) return authError;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user?.email) {
    return errors.validation('Kein E-Mail-Adresse am Konto hinterlegt');
  }

  const sample = sampleOrder(user.user_metadata?.full_name ?? null);
  const subject = `[TEST] ${buildOrderConfirmationSubject(sample)}`;

  const result = await sendTransactionalEmail({
    to: { email: user.email },
    subject,
    html: buildOrderConfirmationHtml(sample),
    text: buildOrderConfirmationText(sample),
    tag: 'order-confirmation-test',
  });

  logger.info('Test order confirmation requested', {
    context: 'api/admin/email/test-order-confirmation',
    metadata: { ok: result.ok, recipientDomain: user.email.split('@')[1] ?? null },
  });

  if (!result.ok) {
    return NextResponse.json(
      { sent: false, reason: result.reason, detail: result.detail },
      { status: result.reason === 'not_configured' ? 503 : 502 },
    );
  }

  return NextResponse.json({ sent: true, to: user.email, messageId: result.messageId });
}
