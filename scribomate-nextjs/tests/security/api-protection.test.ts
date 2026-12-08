// tests/security/api-protection.test.ts
// API authentication enforcement tests.
// Verifies 401 for unauthenticated requests and documents pending user behavior.

import { describe, it, expect } from 'vitest';
import { api } from './helpers/api';
import { getAuthCookie } from './helpers/auth';

// ---------------------------------------------------------------------------
// Unauthenticated: Should return 401
// ---------------------------------------------------------------------------
describe('API: Unauthenticated Access Returns 401', () => {
  const PROTECTED_ENDPOINTS = [
    { method: 'GET' as const, path: '/api/books' },
    { method: 'POST' as const, path: '/api/ai/genre/create' },
    { method: 'POST' as const, path: '/api/whiteboard/session' },
    { method: 'GET' as const, path: '/api/purchases/history' },
  ];

  for (const endpoint of PROTECTED_ENDPOINTS) {
    it(`${endpoint.method} ${endpoint.path} returns 401`, async () => {
      const response =
        endpoint.method === 'GET'
          ? await api.get(endpoint.path)
          : await api.post(endpoint.path, {});
      expect(response.status).toBe(401);
    });
  }
});

// ---------------------------------------------------------------------------
// Pending User: Server-side enforcement (proxy blocks with 403)
// ---------------------------------------------------------------------------
describe('API: Pending User Blocked by Proxy', () => {
  it('pending user calling GET /api/books → 403', async () => {
    const cookie = await getAuthCookie('pending');
    const response = await api.get('/api/books', cookie);
    expect(response.status).toBe(403);

    const body = await response.json();
    expect(body.error.code).toBe('ACCOUNT_PENDING');
  });

  it('pending user calling POST /api/ai/genre/create → 403', async () => {
    const cookie = await getAuthCookie('pending');
    const response = await api.post(
      '/api/ai/genre/create',
      {
        prompt: { description: 'test genre' },
        model: 'gemini-2.5-flash',
        bookLanguage: 'en',
      },
      cookie,
    );
    expect(response.status).toBe(403);

    const body = await response.json();
    expect(body.error.code).toBe('ACCOUNT_PENDING');
  });

  it('pending user CAN access allowed routes (role check)', async () => {
    const cookie = await getAuthCookie('pending');
    const response = await api.get('/api/users/role', cookie);
    // Should NOT be 403 ACCOUNT_PENDING — the route is in PENDING_ALLOWED_API_ROUTES
    expect(response.status).not.toBe(403);
  });
});
