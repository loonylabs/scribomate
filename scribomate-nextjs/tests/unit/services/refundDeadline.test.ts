/**
 * The fourteen-day refund deadline.
 *
 * Trivial arithmetic guarding a legal obligation, which is exactly the
 * combination where an off-by-one goes unnoticed: the badge shows a plausible
 * number, nobody checks, and the day it is wrong the refund is late.
 */

import { describe, it, expect } from 'vitest';
import { daysUntilRefundDue, refundUrgency } from '@/lib/services/billing/refundDeadline';

const RECEIVED = '2026-08-01T12:00:00.000Z';

function at(iso: string) {
  return new Date(iso);
}

describe('daysUntilRefundDue', () => {
  it('gives the full window on the day it arrives', () => {
    expect(daysUntilRefundDue(RECEIVED, at('2026-08-01T12:00:00.000Z'))).toBe(14);
  });

  it('counts down day by day', () => {
    expect(daysUntilRefundDue(RECEIVED, at('2026-08-08T12:00:00.000Z'))).toBe(7);
  });

  it('is zero at the deadline itself, not negative', () => {
    // The last day is still in time — treating it as overdue would raise a
    // false alarm on a refund that is due today.
    expect(daysUntilRefundDue(RECEIVED, at('2026-08-15T12:00:00.000Z'))).toBe(0);
  });

  it('goes negative once the deadline has passed', () => {
    expect(daysUntilRefundDue(RECEIVED, at('2026-08-19T12:00:00.000Z'))).toBe(-4);
  });

  it('still counts the final day as remaining a few hours before it ends', () => {
    expect(daysUntilRefundDue(RECEIVED, at('2026-08-15T09:00:00.000Z'))).toBe(1);
  });

  it('accepts a Date as readily as a string', () => {
    expect(daysUntilRefundDue(at(RECEIVED), at('2026-08-08T12:00:00.000Z'))).toBe(7);
  });
});

describe('refundUrgency', () => {
  it('is fine at the start of the window', () => {
    expect(refundUrgency(RECEIVED, at('2026-08-02T12:00:00.000Z'))).toBe('ok');
  });

  it('warns from three days out', () => {
    expect(refundUrgency(RECEIVED, at('2026-08-12T12:00:00.000Z'))).toBe('due-soon');
  });

  it('still warns rather than alarms on the last day', () => {
    expect(refundUrgency(RECEIVED, at('2026-08-15T12:00:00.000Z'))).toBe('due-soon');
  });

  it('alarms the moment the deadline has passed', () => {
    expect(refundUrgency(RECEIVED, at('2026-08-16T12:00:00.000Z'))).toBe('overdue');
  });
});
