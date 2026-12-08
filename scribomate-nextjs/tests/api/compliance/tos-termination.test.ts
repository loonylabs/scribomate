/**
 * Consent, termination, and what they gate.
 *
 * Three properties, all of which cost a customer something if they break:
 *
 *   - accepting withdraws a running termination. Otherwise a contract ends on a
 *     date that is no longer in dispute, and the user finds out when the account
 *     closes.
 *   - a user under notice cannot buy. They have not agreed to the current terms,
 *     so they must not enter a new contract under them — and credit that expires
 *     with the account weeks later helps nobody.
 *   - spending the existing balance stays open. That is the entire point of
 *     giving notice rather than locking the account: no de-facto forfeiture of
 *     credit already paid for.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const getUser = vi.fn();
const clearFor = vi.fn();
const rpcMock = vi.fn();
const profileMaybeSingle = vi.fn();
const createCheckout = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser } })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      single: profileMaybeSingle,
      maybeSingle: profileMaybeSingle,
    })),
    rpc: rpcMock,
  })),
}));

vi.mock('@/lib/services/compliance/termsNotice.service', () => ({
  termsNoticeService: { clearFor },
  TERMINATION_NOTICE_DAYS: 90,
}));

vi.mock('@/lib/services/billing', () => ({
  PurchaseService: class {
    createLemonSqueezyCheckout = createCheckout;
  },
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const USER = { id: 'user-1', email: 'buyer@example.com' };

/**
 * The checkout route goes through `withValidation`, whose wrapper always takes a
 * route context. Next only passes one for dynamic routes; this stands in for it.
 */
const NO_PARAMS = { params: Promise.resolve({}) };

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: USER }, error: null });
  rpcMock.mockResolvedValue({ data: [{ acceptance_id: 'acc-1' }], error: null });
  profileMaybeSingle.mockResolvedValue({ data: { tos_termination_effective_at: null }, error: null });
  createCheckout.mockResolvedValue({ checkout_url: 'https://example.test/checkout' });
});

describe('accepting the terms', () => {
  it('withdraws a running termination', async () => {
    const { POST } = await import('@/app/api/compliance/tos/accept/route');

    const response = await POST(
      new NextRequest('http://localhost:3000/api/compliance/tos/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
    );

    expect(response.status).toBe(200);
    expect(clearFor).toHaveBeenCalledWith('user-1');
  });

  it('does not record anything for an anonymous caller', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const { POST } = await import('@/app/api/compliance/tos/accept/route');

    const response = await POST(
      new NextRequest('http://localhost:3000/api/compliance/tos/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
    );

    expect(response.status).toBe(401);
    expect(rpcMock).not.toHaveBeenCalled();
    expect(clearFor).not.toHaveBeenCalled();
  });
});

describe('buying while under notice', () => {
  function checkoutRequest() {
    return new NextRequest('http://localhost:3000/api/purchases/checkout-ls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        package_id: 'starter',
        withdrawal_consent: true,
        withdrawal_consent_timestamp: '2026-08-01T10:00:00.000Z',
      }),
    });
  }

  it('is refused once notice has been served', async () => {
    profileMaybeSingle.mockResolvedValue({
      data: { tos_termination_effective_at: '2026-10-30T00:00:00Z' },
      error: null,
    });
    const { POST } = await import('@/app/api/purchases/checkout-ls/route');

    const response = await POST(checkoutRequest(), NO_PARAMS);

    expect(response.status).toBe(400);
    expect(createCheckout).not.toHaveBeenCalled();
  });

  it('is allowed for everyone else', async () => {
    const { POST } = await import('@/app/api/purchases/checkout-ls/route');

    await POST(checkoutRequest(), NO_PARAMS);

    expect(createCheckout).toHaveBeenCalled();
  });
});
