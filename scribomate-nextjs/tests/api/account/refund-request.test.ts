/**
 * Refund request API.
 *
 * The property worth guarding: a client can never name its own payout. The
 * amount is derived on the server from the purchase history, and the user comes
 * from the session — anything else lets a customer post their own figure.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const getUser = vi.fn();
const createMock = vi.fn();
const listForUser = vi.fn();
const calculateRemaining = vi.fn();
const calculateWithdrawal = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser } })),
}));

vi.mock('@/lib/services/billing/refundRequest.service', () => ({
  refundRequestService: {
    create: createMock,
    listForUser,
  },
}));

vi.mock('@/lib/services/billing/refund.service', () => ({
  refundService: {
    calculateRemainingCreditRefund: calculateRemaining,
    calculateWithdrawalRefund: calculateWithdrawal,
  },
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const USER = { id: 'user-1', email: 'buyer@example.com' };

const CALCULATION = {
  refundableCents: 999,
  currency: 'EUR',
  creditsRemaining: 250_000,
  orderBreakdown: [],
};

function post(body: unknown) {
  return new NextRequest('http://localhost:3000/api/account/refund-request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function callPost(body: unknown) {
  const { POST } = await import('@/app/api/account/refund-request/route');
  return POST(post(body));
}

async function callGet() {
  const { GET } = await import('@/app/api/account/refund-request/route');
  return GET();
}

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: USER } });
  listForUser.mockResolvedValue([]);
  calculateRemaining.mockResolvedValue(CALCULATION);
  createMock.mockResolvedValue({ created: true, request: { id: 'req-1', status: 'pending' }, calculation: CALCULATION });
});

describe('POST /api/account/refund-request', () => {
  it('rejects an anonymous caller', async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    const response = await callPost({});

    expect(response.status).toBe(401);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('takes the user from the session, not the body', async () => {
    await callPost({ userId: 'someone-else', reason: 'account_deletion' });

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', email: 'buyer@example.com' })
    );
  });

  it('ignores an amount supplied by the client', async () => {
    await callPost({ reason: 'account_deletion', refundableCents: 999_999 });

    const input = createMock.mock.calls[0][0];
    expect(input).not.toHaveProperty('refundableCents');
  });

  it('creates the request and reports the computed amount', async () => {
    const response = await callPost({ reason: 'account_deletion' });
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.created).toBe(true);
    expect(body.refundableCents).toBe(999);
    expect(body.requestId).toBe('req-1');
  });

  it('refuses a withdrawal without its order', async () => {
    // The claim is the price of one specific order; without it there is
    // nothing to price.
    const response = await callPost({ reason: 'withdrawal' });

    expect(response.status).toBe(400);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('reports an existing open request as a normal outcome', async () => {
    createMock.mockResolvedValue({
      created: false,
      request: { id: 'req-open', status: 'pending' },
      calculation: CALCULATION,
      reason: 'already_open',
    });

    const response = await callPost({ reason: 'account_deletion' });
    const body = await response.json();

    // Not an error: the client shows the request that is already running.
    expect(response.status).toBe(200);
    expect(body.created).toBe(false);
    expect(body.reason).toBe('already_open');
  });

  it('reports having nothing to refund without creating anything', async () => {
    createMock.mockResolvedValue({
      created: false,
      calculation: { ...CALCULATION, refundableCents: 0 },
      reason: 'nothing_refundable',
    });

    const response = await callPost({ reason: 'account_deletion' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reason).toBe('nothing_refundable');
    expect(body.requestId).toBeNull();
  });
});

describe('GET /api/account/refund-request', () => {
  it('rejects an anonymous caller', async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    expect((await callGet()).status).toBe(401);
  });

  it('returns only the caller’s own requests', async () => {
    listForUser.mockResolvedValue([
      {
        id: 'req-1',
        reason: 'account_deletion',
        status: 'pending',
        refundable_cents: 999,
        currency: 'EUR',
        received_at: '2026-08-01T10:00:00Z',
        processed_at: null,
      },
    ]);

    const body = await (await callGet()).json();

    expect(listForUser).toHaveBeenCalledWith('user-1');
    expect(body.requests).toHaveLength(1);
    expect(body.refundableCents).toBe(999);
  });
});
