/**
 * Sends the order confirmation again, from the purchase row alone.
 *
 * The original send happens inside the webhook, where the Lemon Squeezy payload
 * is still at hand. A retry has only the database — which is enough, because
 * everything the template prints is stored on the purchase.
 *
 * The contents come from `loadOrderConfirmationData`, the same loader the
 * webhook and the receipt download use. Three separate queries used to build
 * this message and they disagreed; see the note in that module.
 */

import { logger } from '@/lib/logging';
import { sendOrderConfirmation } from './sendOrderConfirmation';
import { loadOrderConfirmationData } from './orderConfirmationData';

const CONTEXT = 'ResendOrderConfirmation';

export type ResendFailure = 'not_found' | 'no_recipient';

export interface ResendResult {
  ok: boolean;
  reason?: ResendFailure;
  /** The address it was sent to, for the confirmation message. */
  recipient?: string;
}

export async function resendOrderConfirmation(purchaseId: string): Promise<ResendResult> {
  const loaded = await loadOrderConfirmationData(purchaseId);

  if (!loaded) return { ok: false, reason: 'not_found' };

  if (!loaded.recipientEmail) {
    // Nothing to retry against. Reported as its own reason rather than as a
    // send failure, because no amount of retrying will fix it.
    return { ok: false, reason: 'no_recipient' };
  }

  await sendOrderConfirmation({
    purchaseId,
    recipientEmail: loaded.recipientEmail,
    ...loaded.data,
  });

  logger.info('Order confirmation resent', {
    context: CONTEXT,
    metadata: { purchaseId, recipientDomain: loaded.recipientEmail.split('@')[1] ?? null },
  });

  return { ok: true, recipient: loaded.recipientEmail };
}
