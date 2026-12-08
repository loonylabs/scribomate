/**
 * GET /api/auth/gdrive-token
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
}));

vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getValidToken: vi.fn(),
}));

import { createClient } from '@/lib/supabase/server';
import { getValidToken } from '@/lib/services/oauth/oauthTokenStorage.service';
import { GET } from '@/app/api/auth/gdrive-token/route';

const mockCreateClient = vi.mocked(createClient);
const mockGetValidToken = vi.mocked(getValidToken);

describe('GET /api/auth/gdrive-token', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('returns 401 when not authenticated', async () => {
    mockCreateClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
    } as any);

    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns 401 with OAUTH_PROVIDER_RECONNECT_REQUIRED when no OAuth token', async () => {
    mockCreateClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
    } as any);
    mockGetValidToken.mockResolvedValue(null);

    const res = await GET();
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.code).toBe('OAUTH_PROVIDER_RECONNECT_REQUIRED');
  });

  it('returns token and expiresAt when OAuth token is available', async () => {
    mockCreateClient.mockResolvedValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
    } as any);
    mockGetValidToken.mockResolvedValue('ya29.valid-token');

    const before = Date.now();
    const res = await GET();
    const after = Date.now();

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.token).toBe('ya29.valid-token');
    expect(body.expiresAt).toBeGreaterThanOrEqual(before + 55 * 60 * 1000);
    expect(body.expiresAt).toBeLessThanOrEqual(after + 55 * 60 * 1000);
  });
});
