// src/lib/services/billing/refundDeadline.ts
//
// When a refund is due.
//
// A withdrawal has to be paid back within fourteen days of the declaration
// reaching us. Missing that is a breach, not a backlog, so the arithmetic lives
// here where it can be tested rather than inline in a component where an
// off-by-one would only show up as a wrong colour.

/** Statutory window to return the money once a withdrawal has reached us. */
export const WITHDRAWAL_DEADLINE_DAYS = 14;

const DAY_MS = 86_400_000;

/**
 * Whole days left before the refund is overdue. Negative once the deadline has
 * passed, zero on the last day.
 *
 * `now` is injectable so the boundary can be tested without waiting for it.
 */
export function daysUntilRefundDue(receivedAt: string | Date, now: Date = new Date()): number {
  const received = receivedAt instanceof Date ? receivedAt : new Date(receivedAt);
  const deadline = received.getTime() + WITHDRAWAL_DEADLINE_DAYS * DAY_MS;
  return Math.ceil((deadline - now.getTime()) / DAY_MS);
}

export type RefundUrgency = 'overdue' | 'due-soon' | 'ok';

/** Three buckets, because that is what the badge needs to colour itself. */
export function refundUrgency(receivedAt: string | Date, now: Date = new Date()): RefundUrgency {
  const days = daysUntilRefundDue(receivedAt, now);
  if (days < 0) return 'overdue';
  if (days <= 3) return 'due-soon';
  return 'ok';
}
