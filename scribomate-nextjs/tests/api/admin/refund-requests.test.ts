/**
 * Admin refund request API.
 *
 * Two properties are worth guarding here. Every route is admin-only — the queue
 * lists other people's email addresses and payout amounts. And closing a request
 * must go through the settlement RPC rather than a status update, because the
 * credit side has to move in the same transaction; a request marked completed
 * whose credits were never removed needs a human to untangle.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const requireAdminMock = vi.fn();
const getUserRoleMock = vi.fn();
const listMock = vi.fn();
const createMock = vi.fn();
const completeMock = vi.fn();
const updateStatusMock = vi.fn();
const profileMaybeSingle = vi.fn();

vi.mock('@/lib/auth/requireAdmin', () => ({
  requireAdmin: requireAdminMock,
  getUserRole: getUserRoleMock,
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: profileMaybeSingle,
    })),
  })),
}));

vi.mock('@/lib/services/billing/refundRequest.service', () => ({
  refundRequestService: {
    list: listMock,
    create: createMock,
    complete: completeMock,
    updateStatus: updateStatusMock,
  },
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const FORBIDDEN = new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });

function req(url: string, body?: unknown, method = 'POST') {
  return new NextRequest(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminMock.mockResolvedValue(null);
  getUserRoleMock.mockResolvedValue({ userId: 'admin-1', role: 'admin' });
  listMock.mockResolvedValue([]);
  profileMaybeSingle.mockResolvedValue({ data: { email: 'buyer@example.com' }, error: null });
  createMock.mockResolvedValue({
    created: true,
    request: { id: 'req-1' },
    calculation: { refundableCents: 999, currency: 'EUR' },
  });
  completeMock.mockResolvedValue({
    success: true,
    message: 'Refund request completed',
    creditsDeducted: 250_000,
    ordersSettled: 1,
  });
  updateStatusMock.mockResolvedValue({ id: 'req-1', status: 'processing' });
});

describe('GET /api/admin/refund-requests', () => {
  it('refuses a non-admin', async () => {
    requireAdminMock.mockResolvedValue(FORBIDDEN);
    const { GET } = await import('@/app/api/admin/refund-requests/route');

    const response = await GET(req('http://localhost:3000/api/admin/refund-requests', undefined, 'GET'));

    expect(response.status).toBe(403);
    expect(listMock).not.toHaveBeenCalled();
  });

  it('passes the status filter through', async () => {
    const { GET } = await import('@/app/api/admin/refund-requests/route');

    await GET(req('http://localhost:3000/api/admin/refund-requests?status=pending', undefined, 'GET'));

    expect(listMock).toHaveBeenCalledWith({ status: 'pending' });
  });

  it('treats "all" as no filter', async () => {
    const { GET } = await import('@/app/api/admin/refund-requests/route');

    await GET(req('http://localhost:3000/api/admin/refund-requests?status=all', undefined, 'GET'));

    expect(listMock).toHaveBeenCalledWith(undefined);
  });
});

describe('POST /api/admin/refund-requests', () => {
  it('refuses a non-admin', async () => {
    requireAdminMock.mockResolvedValue(FORBIDDEN);
    const { POST } = await import('@/app/api/admin/refund-requests/route');

    const response = await POST(
      req('http://localhost:3000/api/admin/refund-requests', {
        userId: '11111111-1111-4111-8111-111111111111',
        reason: 'account_deletion',
      })
    );

    expect(response.status).toBe(403);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('reads the address from the account instead of the request body', async () => {
    // The address identifies the record once the account is gone; a typo would
    // orphan the refund.
    const { POST } = await import('@/app/api/admin/refund-requests/route');

    await POST(
      req('http://localhost:3000/api/admin/refund-requests', {
        userId: '11111111-1111-4111-8111-111111111111',
        reason: 'account_deletion',
        email: 'attacker@example.com',
      })
    );

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'buyer@example.com' })
    );
  });

  it('keeps the date the declaration arrived', async () => {
    // The statutory clock runs from arrival, not from data entry.
    const { POST } = await import('@/app/api/admin/refund-requests/route');

    await POST(
      req('http://localhost:3000/api/admin/refund-requests', {
        userId: '11111111-1111-4111-8111-111111111111',
        reason: 'withdrawal',
        purchaseId: '22222222-2222-4222-8222-222222222222',
        receivedAt: '2026-07-28T08:00:00.000Z',
      })
    );

    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ receivedAt: '2026-07-28T08:00:00.000Z' })
    );
  });

  it('refuses a withdrawal without its order', async () => {
    const { POST } = await import('@/app/api/admin/refund-requests/route');

    const response = await POST(
      req('http://localhost:3000/api/admin/refund-requests', {
        userId: '11111111-1111-4111-8111-111111111111',
        reason: 'withdrawal',
      })
    );

    expect(response.status).toBe(400);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('reports an unknown user instead of filing an orphan', async () => {
    profileMaybeSingle.mockResolvedValue({ data: null, error: null });
    const { POST } = await import('@/app/api/admin/refund-requests/route');

    const response = await POST(
      req('http://localhost:3000/api/admin/refund-requests', {
        userId: '11111111-1111-4111-8111-111111111111',
        reason: 'account_deletion',
      })
    );

    expect(response.status).toBe(404);
    expect(createMock).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/admin/refund-requests/[id]', () => {
  const params = Promise.resolve({ id: 'req-1' });

  it('refuses a non-admin', async () => {
    requireAdminMock.mockResolvedValue(FORBIDDEN);
    const { PATCH } = await import('@/app/api/admin/refund-requests/[id]/route');

    const response = await PATCH(
      req('http://localhost:3000/api/admin/refund-requests/req-1', { complete: true }, 'PATCH'),
      { params }
    );

    expect(response.status).toBe(403);
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('settles through the RPC, not a status write', async () => {
    const { PATCH } = await import('@/app/api/admin/refund-requests/[id]/route');

    const response = await PATCH(
      req(
        'http://localhost:3000/api/admin/refund-requests/req-1',
        { complete: true, refundReference: 'ls-refund-9' },
        'PATCH'
      ),
      { params }
    );
    const body = await response.json();

    expect(completeMock).toHaveBeenCalledWith('req-1', 'admin-1', 'ls-refund-9', undefined);
    expect(updateStatusMock).not.toHaveBeenCalled();
    expect(body.creditsDeducted).toBe(250_000);
  });

  it('surfaces a refused settlement as a business error', async () => {
    completeMock.mockResolvedValue({
      success: false,
      message: 'Refund request is already completed',
      creditsDeducted: 0,
      ordersSettled: 0,
    });
    const { PATCH } = await import('@/app/api/admin/refund-requests/[id]/route');

    const response = await PATCH(
      req('http://localhost:3000/api/admin/refund-requests/req-1', { complete: true }, 'PATCH'),
      { params }
    );

    expect(response.status).toBe(400);
  });

  it('moves a request to processing without booking anything', async () => {
    const { PATCH } = await import('@/app/api/admin/refund-requests/[id]/route');

    await PATCH(
      req('http://localhost:3000/api/admin/refund-requests/req-1', { status: 'processing' }, 'PATCH'),
      { params }
    );

    expect(updateStatusMock).toHaveBeenCalledWith('req-1', 'processing', expect.anything());
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('rejects an empty update rather than doing nothing quietly', async () => {
    const { PATCH } = await import('@/app/api/admin/refund-requests/[id]/route');

    const response = await PATCH(
      req('http://localhost:3000/api/admin/refund-requests/req-1', {}, 'PATCH'),
      { params }
    );

    expect(response.status).toBe(400);
    expect(updateStatusMock).not.toHaveBeenCalled();
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('cannot set completed through the status field', async () => {
    // Completion has to book credits atomically; a plain status write would
    // close the request and leave the balance untouched.
    const { PATCH } = await import('@/app/api/admin/refund-requests/[id]/route');

    const response = await PATCH(
      req('http://localhost:3000/api/admin/refund-requests/req-1', { status: 'completed' }, 'PATCH'),
      { params }
    );

    expect(response.status).toBe(400);
    expect(updateStatusMock).not.toHaveBeenCalled();
  });
});
