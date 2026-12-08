/**
 * Retrying order confirmations that did not reach the customer.
 *
 * Two things are worth pinning here, and they fail silently if wrong:
 *
 *  - the backoff. Too eager and an outage burns the whole attempt budget in a
 *    minute; too patient and the customer waits days for the withdrawal
 *    instruction they are owed (§ 312f BGB). Neither shows up as an error.
 *  - what counts as success. `resendOrderConfirmation` resolves whether or not
 *    the provider accepted the message, because the send path deliberately
 *    never throws — so a sweep that trusts its own call reports every failed
 *    retry as a delivery.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const resendMock = vi.fn();
const limitMock = vi.fn();
const maybeSingleMock = vi.fn();

vi.mock('@/lib/email/resendOrderConfirmation', () => ({
  resendOrderConfirmation: (...args: unknown[]) => resendMock(...args),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          // The sweep's candidate query continues with .lt().order().limit(),
          // the read-back with .maybeSingle().
          lt: () => ({ order: () => ({ limit: limitMock }) }),
          maybeSingle: maybeSingleMock,
        }),
      }),
    }),
  }),
}));

import {
  isDueForRetry,
  retryPendingConfirmations,
  MAX_ATTEMPTS,
} from '@/lib/email/retryPendingConfirmations';

const NOW = new Date('2026-09-07T12:00:00Z');

/** A candidate whose last attempt was `minutes` ago. */
const candidate = (attempts: number, minutes: number) => ({
  id: `11111111-1111-4111-8111-00000000000${attempts}`,
  confirmation_email_attempts: attempts,
  confirmation_email_at: new Date(NOW.getTime() - minutes * 60_000).toISOString(),
});

describe('isDueForRetry', () => {
  it('waits 15 minutes after the first failure', () => {
    expect(isDueForRetry(candidate(1, 14), NOW)).toBe(false);
    expect(isDueForRetry(candidate(1, 15), NOW)).toBe(true);
  });

  it('backs off further with each attempt', () => {
    expect(isDueForRetry(candidate(2, 59), NOW)).toBe(false);
    expect(isDueForRetry(candidate(2, 60), NOW)).toBe(true);

    expect(isDueForRetry(candidate(3, 6 * 60 - 1), NOW)).toBe(false);
    expect(isDueForRetry(candidate(3, 6 * 60), NOW)).toBe(true);

    expect(isDueForRetry(candidate(4, 24 * 60 - 1), NOW)).toBe(false);
    expect(isDueForRetry(candidate(5, 72 * 60), NOW)).toBe(true);
  });

  it('stops at the attempt cap so a dead address is not retried forever', () => {
    expect(isDueForRetry(candidate(MAX_ATTEMPTS, 10 * 24 * 60), NOW)).toBe(false);
    expect(isDueForRetry(candidate(MAX_ATTEMPTS + 1, 10 * 24 * 60), NOW)).toBe(false);
  });

  it('lets a row through when no attempt time was recorded', () => {
    // Should not occur, but the row would otherwise be stuck forever.
    expect(
      isDueForRetry(
        { id: 'x', confirmation_email_attempts: 1, confirmation_email_at: null },
        NOW
      )
    ).toBe(true);
  });
});

describe('retryPendingConfirmations', () => {
  beforeEach(() => {
    resendMock.mockReset();
    limitMock.mockReset();
    maybeSingleMock.mockReset();
    resendMock.mockResolvedValue({ ok: true });
  });

  it('skips candidates whose backoff has not elapsed', async () => {
    limitMock.mockResolvedValue({ data: [candidate(1, 5)], error: null });

    const result = await retryPendingConfirmations(NOW);

    expect(resendMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({ candidates: 1, due: 0, sent: 0, stillFailing: 0 });
  });

  it('counts a retry as sent only when the row says so afterwards', async () => {
    limitMock.mockResolvedValue({ data: [candidate(1, 30)], error: null });
    maybeSingleMock.mockResolvedValue({ data: { confirmation_email_status: 'sent' } });

    const result = await retryPendingConfirmations(NOW);

    expect(resendMock).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ due: 1, sent: 1, stillFailing: 0 });
  });

  it('does not report a delivery when the send failed again', async () => {
    // The regression this guards: resendOrderConfirmation resolves either way,
    // so trusting its return value would report this as sent.
    limitMock.mockResolvedValue({ data: [candidate(1, 30)], error: null });
    maybeSingleMock.mockResolvedValue({ data: { confirmation_email_status: 'failed' } });

    const result = await retryPendingConfirmations(NOW);

    expect(result).toMatchObject({ due: 1, sent: 0, stillFailing: 1 });
  });

  it('keeps going when one row throws', async () => {
    limitMock.mockResolvedValue({ data: [candidate(1, 30), candidate(2, 120)], error: null });
    resendMock.mockRejectedValueOnce(new Error('loader blew up'));
    maybeSingleMock.mockResolvedValue({ data: { confirmation_email_status: 'sent' } });

    const result = await retryPendingConfirmations(NOW);

    expect(resendMock).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ due: 2, sent: 1, stillFailing: 1 });
  });

  it('returns an empty sweep when the query fails', async () => {
    limitMock.mockResolvedValue({ data: null, error: { message: 'boom' } });

    const result = await retryPendingConfirmations(NOW);

    expect(resendMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({ candidates: 0, due: 0 });
  });
});
