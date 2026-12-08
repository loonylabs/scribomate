/**
 * Deleting an account that still holds paid credit.
 *
 * Two rules, pulling in opposite directions and both real:
 *
 *   - a refund in flight blocks deletion. The payout goes back through Lemon
 *     Squeezy against the original order, and once the account is gone there is
 *     nobody to reconcile it with. Refused with a stated turnaround so the block
 *     cannot become an open-ended obstacle to Art. 17.
 *   - everything else deletes. A bookkeeping failure must never outweigh the
 *     right to erasure, so recording the waiver is best-effort and its failure
 *     does not stop the deletion.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const getUser = vi.fn();
const findOpenRequest = vi.fn();
const recordWaiver = vi.fn();
const deleteUserData = vi.fn();
const anonymizeLegalRecords = vi.fn();
const rpcMock = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser } })),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(() => ({ rpc: rpcMock })),
}));

vi.mock('@/lib/services/entityCascade.service', () => ({
  EntityCascadeService: {
    deleteUserData,
    anonymizeLegalRecords,
  },
}));

vi.mock('@/lib/services/billing/refundRequest.service', () => ({
  refundRequestService: { findOpenRequest, recordWaiver },
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const USER = { id: 'user-1', email: 'buyer@example.com' };

async function callDelete() {
  const { PUT } = await import('@/app/api/users/account/delete/route');
  return PUT();
}

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: USER } });
  findOpenRequest.mockResolvedValue(null);
  recordWaiver.mockResolvedValue(null);
  deleteUserData.mockResolvedValue({ success: true, deleted: {}, errors: [] });
  anonymizeLegalRecords.mockResolvedValue({ success: true, anonymized: {}, errors: [] });
  rpcMock.mockResolvedValue({ error: null });
});

describe('DELETE account with an open refund', () => {
  it('refuses while a request is pending', async () => {
    findOpenRequest.mockResolvedValue({ id: 'req-1', status: 'pending' });

    const response = await callDelete();

    expect(response.status).toBe(400);
    expect(deleteUserData).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it('names a turnaround so the block is not open-ended', async () => {
    findOpenRequest.mockResolvedValue({ id: 'req-1', status: 'processing' });

    const body = await (await callDelete()).json();

    expect(JSON.stringify(body)).toContain('14 Tagen');
  });
});

describe('DELETE account without an open refund', () => {
  it('records the waiver before deleting', async () => {
    // The forgone amount and the fact it was offered have to outlive the
    // account; afterwards there is nothing left to derive them from.
    await callDelete();

    expect(recordWaiver).toHaveBeenCalledWith('user-1', 'buyer@example.com');
    expect(deleteUserData).toHaveBeenCalledWith('user-1', expect.anything());
  });

  it('deletes even when the waiver cannot be recorded', async () => {
    // Art. 17 outweighs our bookkeeping.
    recordWaiver.mockRejectedValue(new Error('insert failed'));

    const response = await callDelete();

    expect(response.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith('delete_auth_user', { target_user_id: 'user-1' });
  });

  it('rejects an anonymous caller before touching anything', async () => {
    getUser.mockResolvedValue({ data: { user: null } });

    const response = await callDelete();

    expect(response.status).toBe(401);
    expect(findOpenRequest).not.toHaveBeenCalled();
    expect(deleteUserData).not.toHaveBeenCalled();
  });
});
