/**
 * Tests for revokeGoogleToken()
 *
 * Verifies Google OAuth token revocation on account deletion (GDS01)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock dependencies before imports
vi.mock('@/lib/logging', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('@/lib/storage/token-encryption', () => ({
  encryptToken: vi.fn((t: string) => `enc_${t}`),
  decryptToken: vi.fn((t: string) => t.replace('enc_', '')),
  refreshAccessToken: vi.fn(),
}));

const mockFrom = vi.fn();
const mockSupabase = { from: mockFrom } as any;

// Mock getUserTokens indirectly by mocking the DB response
function setupUserTokens(refreshToken: string | null) {
  if (!refreshToken) {
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: null, error: null }),
        }),
      }),
    });
  } else {
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({
            data: {
              oauth_tokens: {
                google: {
                  access_token_encrypted: `enc_at_123`,
                  refresh_token_encrypted: `enc_${refreshToken}`,
                  expires_at: new Date(Date.now() + 3600000).toISOString(),
                },
              },
            },
            error: null,
          }),
        }),
      }),
    });
  }
}

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { revokeGoogleToken } from '@/lib/services/oauth/oauthTokenStorage.service';

describe('revokeGoogleToken', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should call Google revocation endpoint with refresh token', async () => {
    setupUserTokens('rt_test_token');
    mockFetch.mockResolvedValue({ ok: true, status: 200 });

    const result = await revokeGoogleToken(mockSupabase, 'user-1');

    expect(result).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/revoke',
      expect.objectContaining({
        method: 'POST',
        body: 'token=rt_test_token',
      })
    );
  });

  it('should return true when no tokens exist', async () => {
    setupUserTokens(null);

    const result = await revokeGoogleToken(mockSupabase, 'user-1');

    expect(result).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('should treat 400 as success (token already revoked)', async () => {
    setupUserTokens('rt_already_revoked');
    mockFetch.mockResolvedValue({ ok: false, status: 400 });

    const result = await revokeGoogleToken(mockSupabase, 'user-1');

    expect(result).toBe(true);
  });

  it('should return false on unexpected status', async () => {
    setupUserTokens('rt_test');
    mockFetch.mockResolvedValue({ ok: false, status: 500 });

    const result = await revokeGoogleToken(mockSupabase, 'user-1');

    expect(result).toBe(false);
  });

  it('should not throw when network error occurs', async () => {
    setupUserTokens('rt_test');
    mockFetch.mockRejectedValue(new Error('Network error'));

    const result = await revokeGoogleToken(mockSupabase, 'user-1');

    expect(result).toBe(false);
  });
});
