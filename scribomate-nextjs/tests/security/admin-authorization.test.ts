// tests/security/admin-authorization.test.ts
// Admin route authorization tests: role gating, ownership checks.
// Updated in Story cms03: Removed tests for deleted /public and /seo routes.

import { describe, it, expect } from 'vitest';
import { api } from './helpers/api';
import { getAuthCookie } from './helpers/auth';

// Endpoints where admin gets 200 (auth check + working DB query)
const ADMIN_ENDPOINTS = [
  { method: 'GET' as const, path: '/api/admin/books', description: 'admin books' },
  { method: 'GET' as const, path: '/api/admin/beta-users', description: 'beta users' },
  { method: 'GET' as const, path: '/api/admin/coupons', description: 'coupons' },
];


// ---------------------------------------------------------------------------
// Anonymous: Should return 401
// ---------------------------------------------------------------------------
describe('Admin Routes: Anonymous Gets 401', () => {
  for (const endpoint of ADMIN_ENDPOINTS) {
    it(`anonymous → ${endpoint.path} returns 401`, async () => {
      const response = await api.get(endpoint.path);
      expect(response.status).toBe(401);
    });
  }
});

// ---------------------------------------------------------------------------
// Approved User (non-admin): Should return 403
// ---------------------------------------------------------------------------
describe('Admin Routes: Approved User Gets 403', () => {
  for (const endpoint of ADMIN_ENDPOINTS) {
    it(`approved user → ${endpoint.path} returns 403`, async () => {
      const cookie = await getAuthCookie('approved');
      const response = await api.get(endpoint.path, cookie);
      expect(response.status).toBe(403);
    });
  }
});

// ---------------------------------------------------------------------------
// Pending User (non-admin): Should return 401 or 403
// ---------------------------------------------------------------------------
describe('Admin Routes: Pending User Gets 401/403', () => {
  for (const endpoint of ADMIN_ENDPOINTS) {
    it(`pending user → ${endpoint.path} returns 401 or 403`, async () => {
      const cookie = await getAuthCookie('pending');
      const response = await api.get(endpoint.path, cookie);
      expect([401, 403]).toContain(response.status);
    });
  }
});

// ---------------------------------------------------------------------------
// Admin: Should return 200
// ---------------------------------------------------------------------------
describe('Admin Routes: Admin Gets 200', () => {
  for (const endpoint of ADMIN_ENDPOINTS) {
    it(`admin → ${endpoint.path} returns 200`, async () => {
      const cookie = await getAuthCookie('admin');
      const response = await api.get(endpoint.path, cookie);
      expect(response.status).toBe(200);
    });
  }
});

// ---------------------------------------------------------------------------
// CMS Admin Routes: Role Gating
// ---------------------------------------------------------------------------
describe('CMS Admin Routes: Role Gating', () => {
  it('anonymous cannot access CMS admin channels', async () => {
    const response = await api.get('/api/admin/cms/channels');
    expect(response.status).toBe(401);
  });

  it('approved user (non-admin) cannot access CMS admin channels', async () => {
    const cookie = await getAuthCookie('approved');
    const response = await api.get('/api/admin/cms/channels', cookie);
    expect(response.status).toBe(403);
  });

  it('admin can access CMS admin channels', async () => {
    const cookie = await getAuthCookie('admin');
    const response = await api.get('/api/admin/cms/channels', cookie);
    expect(response.status).toBe(200);
  });
});
