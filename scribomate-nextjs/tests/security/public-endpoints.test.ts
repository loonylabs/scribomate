// tests/security/public-endpoints.test.ts
// Verify intentionally public endpoints work without authentication.
// Public routes are defined in src/proxy.ts PUBLIC_ROUTES list.
// These should return 200 (or valid non-401 status), never 401.

import { describe, it, expect } from 'vitest';
import { api } from './helpers/api';

// ---------------------------------------------------------------------------
// Routes listed in proxy.ts PUBLIC_ROUTES (API subset)
// ---------------------------------------------------------------------------
describe('Public Endpoints: No Auth Required (proxy PUBLIC_ROUTES)', () => {
  it('GET /api/cms/channels → 200', async () => {
    const res = await api.get('/api/cms/channels');
    expect(res.status).toBe(200);
  });

  it('GET /api/cms/channels/{name}/books → 200 or 404 (not 401)', async () => {
    const res = await api.get('/api/cms/channels/kids/books');
    expect(res.status).not.toBe(401);
    expect([200, 404]).toContain(res.status);
  });
});

// ---------------------------------------------------------------------------
// Routes NOT in PUBLIC_ROUTES — proxy blocks them with 401
// This verifies the proxy correctly enforces auth on non-public routes.
// ---------------------------------------------------------------------------
describe('Proxy Auth Enforcement: Non-public routes blocked', () => {
  it('GET /api/tiers → 401 (not in PUBLIC_ROUTES)', async () => {
    const res = await api.get('/api/tiers');
    expect(res.status).toBe(401);
  });

  it('GET /api/overlays/list → 401 (not in PUBLIC_ROUTES)', async () => {
    const res = await api.get('/api/overlays/list');
    expect(res.status).toBe(401);
  });

  it('GET /api/compliance/tos/version → 401 (not in PUBLIC_ROUTES)', async () => {
    const res = await api.get('/api/compliance/tos/version');
    expect(res.status).toBe(401);
  });

  it('GET /api/ai-assistant/health → 401 (not in PUBLIC_ROUTES)', async () => {
    const res = await api.get('/api/ai-assistant/health');
    expect(res.status).toBe(401);
  });
});
