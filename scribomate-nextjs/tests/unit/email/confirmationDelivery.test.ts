/**
 * Recording whether the order confirmation actually arrived.
 *
 * The confirmation carries the withdrawal instruction on a durable medium
 * (§ 312f BGB), so a failed send is an unmet obligation rather than a cosmetic
 * problem. It used to leave nothing behind but a log line — these tests pin the
 * three things that changed:
 *
 *  - every outcome is written onto the purchase, including "no recipient",
 *    which no retry can fix and which must not look like a send failure;
 *  - a successful send clears the previous error, so a resolved failure stops
 *    presenting itself as one;
 *  - recording never breaks sending. The credits are already granted by the
 *    time this runs, and a bookkeeping problem must not turn into a payment
 *    problem.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const sendMock = vi.fn();
const updateMock = vi.fn();
const maybeSingleMock = vi.fn();

vi.mock('@/lib/email/brevo.client', () => ({
  sendTransactionalEmail: (...args: unknown[]) => sendMock(...args),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: maybeSingleMock }) }),
      update: (values: Record<string, unknown>) => ({
        eq: (_col: string, id: string) => updateMock(values, id),
      }),
    }),
  }),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { sendOrderConfirmation } from '@/lib/email/sendOrderConfirmation';

const REQUEST = {
  purchaseId: '11111111-1111-4111-8111-111111111111',
  recipientEmail: 'buyer@example.com',
  customerName: 'Buyer',
  orderNumber: 1234528,
  purchasedAt: '2026-07-30T10:00:00Z',
  packageName: 'Starter',
  credits: 500,
  paidTotalCents: 999,
  paidTaxCents: 159,
  currency: 'EUR',
  consentText: 'Ich verlange die sofortige Ausführung …',
};

beforeEach(() => {
  vi.clearAllMocks();
  maybeSingleMock.mockResolvedValue({ data: { confirmation_email_attempts: 0 }, error: null });
  updateMock.mockResolvedValue({ error: null });
  sendMock.mockResolvedValue({ ok: true });
});

describe('order confirmation delivery tracking', () => {
  it('records a successful send against the purchase', async () => {
    await sendOrderConfirmation(REQUEST);

    expect(updateMock).toHaveBeenCalledTimes(1);
    const [values, id] = updateMock.mock.calls[0];
    expect(id).toBe(REQUEST.purchaseId);
    expect(values.confirmation_email_status).toBe('sent');
    expect(values.confirmation_email_at).toBeTruthy();
    // A resolved failure must stop looking like a failure.
    expect(values.confirmation_email_error).toBeNull();
  });

  it('records a failure with the provider detail, and does not throw', async () => {
    sendMock.mockResolvedValue({ ok: false, reason: 'provider_rejected', detail: '421 4.7.28' });

    await expect(sendOrderConfirmation(REQUEST)).resolves.toBeUndefined();

    const [values] = updateMock.mock.calls[0];
    expect(values.confirmation_email_status).toBe('failed');
    expect(values.confirmation_email_error).toBe('421 4.7.28');
  });

  it('separates "no recipient" from a failed send', async () => {
    // No retry will ever fix a missing address, so it must not sit in the
    // retry queue pretending it might.
    await sendOrderConfirmation({ ...REQUEST, recipientEmail: '' });

    expect(sendMock).not.toHaveBeenCalled();
    const [values] = updateMock.mock.calls[0];
    expect(values.confirmation_email_status).toBe('no_recipient');
  });

  it('counts attempts so a repeatedly failing address is visible as one', async () => {
    maybeSingleMock.mockResolvedValue({ data: { confirmation_email_attempts: 2 }, error: null });
    sendMock.mockResolvedValue({ ok: false, reason: 'provider_rejected', detail: 'nope' });

    await sendOrderConfirmation(REQUEST);

    const [values] = updateMock.mock.calls[0];
    expect(values.confirmation_email_attempts).toBe(3);
  });

  it('still succeeds when the outcome cannot be written', async () => {
    // Bookkeeping must never become a payment problem: the credits are already
    // granted by the time this runs.
    updateMock.mockResolvedValue({ error: { message: 'connection lost' } });

    await expect(sendOrderConfirmation(REQUEST)).resolves.toBeUndefined();
    expect(sendMock).toHaveBeenCalledTimes(1);
  });
});
