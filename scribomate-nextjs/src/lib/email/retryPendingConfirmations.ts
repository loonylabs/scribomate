/**
 * Retries order confirmations that did not reach the customer.
 *
 * The original send happens once, inside the webhook. Until this module
 * existed that was the only attempt ever made: a confirmation that failed
 * stayed failed until an admin opened `/admin/order-emails` and clicked. Both
 * outages we have had were transient in the sense that mattered — a throttled
 * relay on 2026-07-30, an IP block at Brevo on 2026-09-06 — so the mail would
 * have gone out on its own had anything tried again.
 *
 * The confirmation carries the withdrawal instruction on a durable medium
 * (§ 312f BGB), so the retry is not a convenience. `confirmation_email_attempts`
 * has been on the purchase row since delivery tracking was added; this is the
 * counter finally being used for what it was named after.
 *
 * `no_recipient` is never retried. No amount of trying fixes a missing
 * address, and burning attempts on it would push the row past MAX_ATTEMPTS and
 * hide it from a fix that would work.
 */

import { logger } from '@/lib/logging';
import { getAdminClient } from '@/lib/supabase/admin';
import { resendOrderConfirmation } from './resendOrderConfirmation';

const CONTEXT = 'RetryOrderConfirmations';

/**
 * Total attempts — the original send included — after which a purchase stops
 * being retried and waits for a human on `/admin/order-emails`.
 */
export const MAX_ATTEMPTS = 6;

/** How many purchases a single sweep touches, so one run stays bounded. */
export const BATCH_SIZE = 25;

/**
 * Minimum wait before the next attempt, keyed by attempts already made.
 *
 * Heuristic, not derived: the shape is chosen to cover the two failures we
 * have actually seen — a throttled relay that clears within minutes, and a
 * provider-side block that needed a human — so it tries quickly first and then
 * backs off rather than hammering a door that will not open today. The last
 * entry is the wait before attempt 6, which is also the last.
 */
const BACKOFF_MINUTES: Readonly<Record<number, number>> = {
  1: 15,
  2: 60,
  3: 6 * 60,
  4: 24 * 60,
  5: 72 * 60,
};

export interface RetryCandidate {
  id: string;
  confirmation_email_attempts: number | null;
  confirmation_email_at: string | null;
}

export interface RetrySweepResult {
  /** Rows that were failed and still under the attempt cap. */
  candidates: number;
  /** Of those, the ones whose backoff had elapsed. */
  due: number;
  /** Retries that landed, confirmed by re-reading the row. */
  sent: number;
  /** Retries that failed again. */
  stillFailing: number;
}

/**
 * Whether a failed confirmation may be tried again now.
 *
 * Exported for the tests: the backoff is the part most likely to be wrong in a
 * way nothing else would notice — too eager burns the attempt budget during an
 * outage, too patient leaves the customer without their copy for days.
 */
export function isDueForRetry(candidate: RetryCandidate, now: Date): boolean {
  const attempts = candidate.confirmation_email_attempts ?? 0;

  if (attempts >= MAX_ATTEMPTS) return false;

  const waitMinutes = BACKOFF_MINUTES[attempts];
  // An attempt count outside the table means the row was written by something
  // this module does not understand. Leave it to a human rather than guess.
  if (waitMinutes === undefined) return false;

  // No recorded attempt time with a failed status should not happen, but if it
  // does the row is stuck forever unless we let it through.
  if (!candidate.confirmation_email_at) return true;

  const last = new Date(candidate.confirmation_email_at).getTime();
  if (Number.isNaN(last)) return true;

  return now.getTime() - last >= waitMinutes * 60_000;
}

/**
 * Retries every confirmation whose backoff has elapsed.
 *
 * Never throws: this runs from a cron trigger, and a sweep that dies on one bad
 * row must not take the rest of the batch with it.
 */
export async function retryPendingConfirmations(now: Date = new Date()): Promise<RetrySweepResult> {
  const result: RetrySweepResult = { candidates: 0, due: 0, sent: 0, stillFailing: 0 };
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('bill_credit_purchases')
    .select('id, confirmation_email_attempts, confirmation_email_at')
    // 'failed' only — 'no_recipient' is excluded by name rather than by a
    // negation, so a future status cannot quietly opt itself into retrying.
    .eq('confirmation_email_status', 'failed')
    .lt('confirmation_email_attempts', MAX_ATTEMPTS)
    .order('confirmation_email_at', { ascending: true, nullsFirst: true })
    .limit(BATCH_SIZE);

  if (error) {
    logger.error('Could not load confirmations to retry', {
      context: CONTEXT,
      error: error.message,
    });
    return result;
  }

  const candidates = (data ?? []) as RetryCandidate[];
  result.candidates = candidates.length;

  for (const candidate of candidates) {
    if (!isDueForRetry(candidate, now)) continue;
    result.due += 1;

    try {
      await resendOrderConfirmation(candidate.id);
    } catch (error) {
      // resendOrderConfirmation records its own outcome; an exception here is
      // the loader failing, not the send.
      logger.error('Retry threw before the send', {
        context: CONTEXT,
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { purchaseId: candidate.id },
      });
      result.stillFailing += 1;
      continue;
    }

    // Read the outcome back rather than trusting the call that produced it —
    // `resendOrderConfirmation` resolves whether or not Brevo accepted the
    // message, because the send path deliberately never throws.
    const { data: after } = await supabase
      .from('bill_credit_purchases')
      .select('confirmation_email_status')
      .eq('id', candidate.id)
      .maybeSingle();

    if (after?.confirmation_email_status === 'sent') {
      result.sent += 1;
    } else {
      result.stillFailing += 1;
    }
  }

  if (result.due > 0) {
    logger.info('Retried order confirmations', { context: CONTEXT, metadata: { ...result } });
  }

  return result;
}
