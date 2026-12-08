// tests/security/admin-write-endpoints.test.ts
// NEW: Admin write endpoint authorization tests.
// Verifies non-admins cannot POST/PATCH/DELETE admin-only resources.

import { describe, it, expect } from 'vitest';
import { api } from './helpers/api';
import { getAuthCookie } from './helpers/auth';

// ---------------------------------------------------------------------------
// POST /api/admin/coupons — Create coupon
// ---------------------------------------------------------------------------
describe('Admin Write: POST /api/admin/coupons', () => {
  it('anonymous → 401', async () => {
    const response = await api.post('/api/admin/coupons', {
      code: 'TEST-UNAUTHORIZED',
      discount_percent: 10,
    });
    expect(response.status).toBe(401);
  });

  it('approved user → 403', async () => {
    const cookie = await getAuthCookie('approved');
    const response = await api.post(
      '/api/admin/coupons',
      { code: 'TEST-UNAUTHORIZED', discount_percent: 10 },
      cookie,
    );
    expect(response.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// PATCH /api/admin/beta-users/[id] — Update beta user status
// ---------------------------------------------------------------------------
describe('Admin Write: PATCH /api/admin/beta-users/[id]', () => {
  const FAKE_ID = 'e2e00000-0000-4000-a000-000000000002'; // approved user ID

  it('anonymous → 401', async () => {
    const response = await api.patch(
      `/api/admin/beta-users/${FAKE_ID}`,
      { account_status: 'approved' },
    );
    expect(response.status).toBe(401);
  });

  it('approved user → 403', async () => {
    const cookie = await getAuthCookie('approved');
    const response = await api.patch(
      `/api/admin/beta-users/${FAKE_ID}`,
      { account_status: 'approved' },
      cookie,
    );
    expect(response.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// PATCH /api/admin/coupons/[id] — Update coupon
// ---------------------------------------------------------------------------
describe('Admin Write: PATCH /api/admin/coupons/[id]', () => {
  const FAKE_COUPON_ID = '00000000-0000-0000-0000-000000000000';

  it('anonymous → 401', async () => {
    const response = await api.patch(
      `/api/admin/coupons/${FAKE_COUPON_ID}`,
      { is_active: false },
    );
    expect(response.status).toBe(401);
  });

  it('approved user → 403', async () => {
    const cookie = await getAuthCookie('approved');
    const response = await api.patch(
      `/api/admin/coupons/${FAKE_COUPON_ID}`,
      { is_active: false },
      cookie,
    );
    expect(response.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// DELETE /api/admin/coupons/[id] — Delete coupon
// ---------------------------------------------------------------------------
describe('Admin Write: DELETE /api/admin/coupons/[id]', () => {
  const FAKE_COUPON_ID = '00000000-0000-0000-0000-000000000000';

  it('anonymous → 401', async () => {
    const response = await api.delete(`/api/admin/coupons/${FAKE_COUPON_ID}`);
    expect(response.status).toBe(401);
  });

  it('approved user → 403', async () => {
    const cookie = await getAuthCookie('approved');
    const response = await api.delete(`/api/admin/coupons/${FAKE_COUPON_ID}`, cookie);
    expect(response.status).toBe(403);
  });
});
