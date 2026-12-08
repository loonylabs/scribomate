/**
 * Serving notice of changed terms.
 *
 * This run decides when contracts end, so the properties worth guarding are
 * about dates and honesty rather than about mail formatting:
 *
 *   - only a first notice sets the deadline; a reminder must not extend it
 *   - the dates are written after a confirmed send, never before — a record
 *     claiming a notice that failed would end a contract on a date the customer
 *     was never told about
 *   - a failed delivery is counted, not swallowed
 *
 * Since 2026-08-05 the run also writes a protocol row per notice
 * (`aud_tos_termination_notices`) with six items; three of them
 * existed nowhere, and the outcome could not live on `user_profiles` because
 * acceptance clears those fields — a protocol that disappears when the customer
 * agrees is not a protocol.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const sendEmail = vi.fn();
const calculateRemaining = vi.fn();
const updateSpy = vi.fn();
const noticeInsertSpy = vi.fn();
const noticeUpdateSpy = vi.fn();
/** Filters applied to the protocol update — proof that it is scoped, not global. */
const noticeUpdateFilters = vi.fn();

let acceptances: Array<{ user_id: string }> = [];
let profiles: Array<{
  id: string;
  email: string | null;
  display_name: string | null;
  tos_termination_notified_at: string | null;
}> = [];

vi.mock('@/lib/email/brevo.client', () => ({
  sendTransactionalEmail: sendEmail,
}));

vi.mock('@/lib/services/billing/refund.service', () => ({
  refundService: { calculateRemainingCreditRefund: calculateRemaining },
}));

vi.mock('@/lib/config/version.config', () => ({
  CURRENT_TOS_VERSION: '2026-07-31',
  APP_VERSION: '0.11.2',
  MIN_CLIENT_VERSION: '0.11.0',
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({
    from(table: string) {
      if (table === 'aud_tos_acceptances') {
        const chain = {
          select: () => chain,
          eq: () => chain,
          not: () => Promise.resolve({ data: acceptances, error: null }),
        };
        return chain;
      }
      if (table === 'user_profiles') {
        const chain = {
          select: () => Promise.resolve({ data: profiles, error: null }),
          update: (values: Record<string, unknown>) => {
            updateSpy(values);
            const after = {
              eq: () => Promise.resolve({ data: null, error: null }),
              not: () => Promise.resolve({ data: null, error: null }),
            };
            return {
              eq: () => after,
              not: () => after,
            };
          },
        };
        return chain;
      }
      if (table === 'aud_tos_termination_notices') {
        return {
          insert: (values: Record<string, unknown>) => {
            noticeInsertSpy(values);
            return Promise.resolve({ data: null, error: null });
          },
          update: (values: Record<string, unknown>) => {
            noticeUpdateSpy(values);
            const filters: Record<string, unknown> = {};
            const chain = {
              eq: (col: string, val: unknown) => {
                filters[col] = val;
                return chain;
              },
              // `.is('outcome', null)` terminates the call in the service.
              is: (col: string, val: unknown) => {
                filters[col] = val;
                noticeUpdateFilters(filters);
                return Promise.resolve({ data: null, error: null });
              },
            };
            return chain;
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  })),
}));

async function service() {
  const mod = await import('@/lib/services/compliance/termsNotice.service');
  return mod;
}

beforeEach(() => {
  vi.clearAllMocks();
  sendEmail.mockResolvedValue({ ok: true, messageId: 'msg-1' });
  calculateRemaining.mockResolvedValue({
    refundableCents: 999,
    currency: 'EUR',
    creditsRemaining: 250_000,
    orderBreakdown: [],
  });
  acceptances = [];
  profiles = [
    { id: 'user-1', email: 'one@example.com', display_name: 'Eins', tos_termination_notified_at: null },
  ];
});

describe('terms notice run', () => {
  it('leaves out anyone who already accepted the current version', async () => {
    profiles = [
      { id: 'user-1', email: 'one@example.com', display_name: null, tos_termination_notified_at: null },
      { id: 'user-2', email: 'two@example.com', display_name: null, tos_termination_notified_at: null },
    ];
    acceptances = [{ user_id: 'user-2' }];

    const { termsNoticeService } = await service();
    const result = await termsNoticeService.run();

    expect(result.candidates).toBe(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0].to.email).toBe('one@example.com');
  });

  it('sets the deadline the configured number of days out', async () => {
    const { termsNoticeService, TERMINATION_NOTICE_DAYS } = await service();
    const result = await termsNoticeService.run();

    const days = Math.round(
      (new Date(result.effectiveAt).getTime() - Date.now()) / 86_400_000
    );
    expect(days).toBe(TERMINATION_NOTICE_DAYS);
  });

  it('records the dates only after the mail actually went out', async () => {
    const { termsNoticeService } = await service();
    await termsNoticeService.run();

    const written = updateSpy.mock.calls.map((c) => c[0])[0];
    expect(written.tos_termination_notified_at).toBeTruthy();
    expect(written.tos_termination_effective_at).toBeTruthy();
  });

  it('writes no dates when delivery failed', async () => {
    // Otherwise the record would claim a notice the customer never received,
    // and the contract would end on a date nobody told them about.
    sendEmail.mockResolvedValue({ ok: false, reason: 'request_failed', detail: 'HTTP 500' });

    const { termsNoticeService } = await service();
    const result = await termsNoticeService.run();

    expect(result.sent).toBe(0);
    expect(result.failed).toBe(1);
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('reports a profile without an address instead of skipping it quietly', async () => {
    // Such an account can never be given notice properly — worth surfacing.
    profiles = [{ id: 'user-1', email: null, display_name: null, tos_termination_notified_at: null }];

    const { termsNoticeService } = await service();
    const result = await termsNoticeService.run();

    expect(result.failed).toBe(1);
    expect(result.failures[0]).toEqual({ userId: 'user-1', reason: 'no_email' });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('skips the already-notified on a first run', async () => {
    profiles = [
      {
        id: 'user-1',
        email: 'one@example.com',
        display_name: null,
        tos_termination_notified_at: '2026-07-01T10:00:00Z',
      },
    ];

    const { termsNoticeService } = await service();
    const result = await termsNoticeService.run();

    expect(result.skipped).toBe(1);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('reminds only those already notified, and does not move their deadline', async () => {
    // A reminder that extended the period would reset the clock every time it
    // was sent — the termination would never arrive.
    profiles = [
      {
        id: 'user-1',
        email: 'one@example.com',
        display_name: null,
        tos_termination_notified_at: '2026-07-01T10:00:00Z',
      },
      { id: 'user-2', email: 'two@example.com', display_name: null, tos_termination_notified_at: null },
    ];

    const { termsNoticeService } = await service();
    const result = await termsNoticeService.run({ reminder: true });

    expect(result.sent).toBe(1);
    expect(sendEmail.mock.calls[0][0].to.email).toBe('one@example.com');
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('names the amount still owed so the mail can be acted on', async () => {
    const { termsNoticeService } = await service();
    await termsNoticeService.run();

    const text = sendEmail.mock.calls[0][0].text as string;
    expect(text).toContain('9,99');
  });

  it('changes nothing on a dry run', async () => {
    const { termsNoticeService } = await service();
    const result = await termsNoticeService.run({ dryRun: true });

    expect(result.candidates).toBe(1);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
    expect(noticeInsertSpy).not.toHaveBeenCalled();
  });
});

/**
 * The six items each notice records: when it was sent, to
 * which address, which terms version, the end date, the paid balance at the time,
 * and how it ended.
 */
describe('terms notice protocol', () => {
  it('records all six items for a notice that went out', async () => {
    const { termsNoticeService } = await service();
    await termsNoticeService.run();

    expect(noticeInsertSpy).toHaveBeenCalledOnce();
    const row = noticeInsertSpy.mock.calls[0][0];

    expect(row.user_id).toBe('user-1');
    // Snapshot, not a live read: the address on the profile can change afterwards.
    expect(row.email_at_notice).toBe('one@example.com');
    expect(row.tos_version).toBe('2026-07-31');
    expect(row.effective_at).toBeTruthy();
    // The balance the mail named. Not recomputable later — the ledger goes with
    // the account.
    expect(row.refundable_cents).toBe(999);
    expect(row.refundable_currency).toBe('EUR');
    expect(row.credits_at_notice).toBe(250_000);
    expect(row.is_reminder).toBe(false);
    // sent_at and the outcome are left to the database: DEFAULT now() for the
    // former, NULL until something happens for the latter.
    expect(row.outcome).toBeUndefined();
  });

  it('writes nothing when delivery failed', async () => {
    // A protocol entry for an undelivered notice would be the worst kind of
    // record: it would look like proof of service.
    sendEmail.mockResolvedValue({ ok: false, reason: 'request_failed', detail: 'HTTP 500' });

    const { termsNoticeService } = await service();
    await termsNoticeService.run();

    expect(noticeInsertSpy).not.toHaveBeenCalled();
  });

  it('marks a reminder as one, on the deadline the first notice set', async () => {
    profiles = [
      {
        id: 'user-1',
        email: 'one@example.com',
        display_name: null,
        tos_termination_notified_at: '2026-07-01T10:00:00Z',
      },
    ];

    const { termsNoticeService } = await service();
    await termsNoticeService.run({ reminder: true });

    const row = noticeInsertSpy.mock.calls[0][0];
    expect(row.is_reminder).toBe(true);
    // 90 days after the original notice, not 90 days from today.
    expect(row.effective_at).toBe('2026-09-29T10:00:00.000Z');
  });

  it('marks the outcome accepted instead of deleting the record', async () => {
    const { termsNoticeService } = await service();
    await termsNoticeService.clearFor('user-1');

    // The two gate-driving fields are still cleared — that part was right.
    expect(updateSpy).toHaveBeenCalledWith({
      tos_termination_notified_at: null,
      tos_termination_effective_at: null,
    });
    // What is new: the evidence survives, with an outcome.
    expect(noticeUpdateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'accepted', outcome_at: expect.any(String) })
    );
  });

  it('records a termination when the deadline passed', async () => {
    const { termsNoticeService } = await service();
    await termsNoticeService.recordOutcome('user-1', 'terminated');

    expect(noticeUpdateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'terminated' })
    );
  });

  it('touches only the addressed person’s open rows', async () => {
    // Without both filters a single acceptance would rewrite the history of
    // every notice ever sent, to everyone.
    const { termsNoticeService } = await service();
    await termsNoticeService.recordOutcome('user-1', 'accepted');

    expect(noticeUpdateFilters).toHaveBeenCalledWith({ user_id: 'user-1', outcome: null });
  });
});
