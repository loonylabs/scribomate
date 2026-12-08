/**
 * Internal Storage Proxy Route — auth smoke tests.
 *
 * The route's core job (streaming bytes from Google Drive, Range-request
 * handling, token refresh, etc.) is exercised via manual QA + the E2E
 * zero-egress test. These unit tests focus on the **auth boundary** —
 * the single behaviour a regression could silently break and re-enable
 * client-side Railway egress.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { generateStorageProxyToken } from '@/lib/auth/storageProxyToken';

// Supabase service-role client — the route imports it dynamically. We stub
// a minimal job lookup so the request can progress past auth into the
// GDrive-streaming branch, where the mocked googleapis client terminates.
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          filter: vi.fn(() => ({
            limit: vi.fn(() =>
              Promise.resolve({
                data: [{ user_id: 'user-1', id: 'job-1', metadata: {}, export_type: 'section-audio', file_url: null }],
                error: null,
              }),
            ),
          })),
        })),
        filter: vi.fn(() => ({
          limit: vi.fn(() =>
            Promise.resolve({
              data: [{ user_id: 'user-1', id: 'job-1', metadata: {}, export_type: 'section-audio', file_url: null }],
              error: null,
            }),
          ),
        })),
      })),
    })),
    storage: {
      from: vi.fn(() => ({
        createSignedUrl: vi.fn(() => Promise.resolve({ data: { signedUrl: 'https://stub' }, error: null })),
      })),
    },
  })),
}));

vi.mock('@/lib/services/oauth/oauthTokenStorage.service', () => ({
  getValidToken: vi.fn(() => Promise.resolve('gdrive-token')),
  refreshUserTokens: vi.fn(),
  OAuthRefreshError: class extends Error {
    constructor(public provider: string, public code: string) {
      super('stub');
      this.name = 'OAuthRefreshError';
    }
    isPermanent() {
      return true;
    }
  },
}));

vi.mock('googleapis', () => ({
  google: {
    auth: { OAuth2: class { setCredentials() {} } },
    drive: () => ({
      files: {
        get: vi.fn((params) => {
          if (params.alt === 'media') {
            return Promise.resolve({ data: new ArrayBuffer(4) });
          }
          return Promise.resolve({ data: { mimeType: 'audio/mpeg', name: 'f.mp3', size: '4' } });
        }),
      },
    }),
  },
}));

// Import AFTER mocks
import { GET } from '@/app/api/storage/internal-proxy/route';

describe('/api/storage/internal-proxy — auth boundary', () => {
  const originalSecret = process.env.INTERNAL_PROXY_SECRET;
  const originalSvcKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(() => {
    process.env.INTERNAL_PROXY_SECRET = 'test-secret-ok';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role';
    // Token signing uses the service-role key as HMAC secret — generate tokens
    // inside tests only AFTER setting this env var.
  });

  afterEach(() => {
    process.env.INTERNAL_PROXY_SECRET = originalSecret;
    process.env.SUPABASE_SERVICE_ROLE_KEY = originalSvcKey;
    vi.clearAllMocks();
  });

  function makeRequest(url: string, headers: Record<string, string> = {}): NextRequest {
    return new NextRequest(new Request(url, { headers }));
  }

  it('returns 400 when id/provider is missing', async () => {
    const res = await GET(makeRequest('http://test.local/api/storage/internal-proxy'));
    expect(res.status).toBe(400);
  });

  it('returns 403 without secret header and without spt token', async () => {
    const res = await GET(
      makeRequest('http://test.local/api/storage/internal-proxy?id=file-1&provider=google_drive'),
    );
    expect(res.status).toBe(403);
  });

  it('returns 403 with wrong secret header', async () => {
    const res = await GET(
      makeRequest('http://test.local/api/storage/internal-proxy?id=file-1&provider=google_drive', {
        'x-internal-proxy-secret': 'wrong-secret',
      }),
    );
    expect(res.status).toBe(403);
  });

  it('returns 500 when header auth is attempted but server secret is not configured', async () => {
    delete process.env.INTERNAL_PROXY_SECRET;
    const res = await GET(
      makeRequest('http://test.local/api/storage/internal-proxy?id=file-1&provider=google_drive', {
        'x-internal-proxy-secret': 'anything',
      }),
    );
    expect(res.status).toBe(500);
  });

  it('returns 403 (not 500) when no credentials are provided and server secret is missing', async () => {
    // The misconfig must not block the spt path — bare requests without any
    // credential should fail closed with 403, not surface the misconfig.
    delete process.env.INTERNAL_PROXY_SECRET;
    const res = await GET(
      makeRequest('http://test.local/api/storage/internal-proxy?id=file-1&provider=google_drive'),
    );
    expect(res.status).toBe(403);
  });

  it('accepts a valid spt token even when INTERNAL_PROXY_SECRET is missing', async () => {
    // Critical regression guard: spt is HMAC-signed with the service-role key
    // and must work independently of the header-auth env var. Remotion-rendered
    // <img>/<video>/<audio> URLs rely on this path.
    const spt = generateStorageProxyToken('file-1');
    delete process.env.INTERNAL_PROXY_SECRET;
    const res = await GET(
      makeRequest(
        `http://test.local/api/storage/internal-proxy?id=file-1&provider=google_drive&spt=${spt}`,
      ),
    );
    expect([200, 206]).toContain(res.status);
  });

  it('accepts a valid X-Internal-Proxy-Secret header', async () => {
    const res = await GET(
      makeRequest('http://test.local/api/storage/internal-proxy?id=file-1&provider=google_drive', {
        'x-internal-proxy-secret': 'test-secret-ok',
      }),
    );
    // Request passes auth → mocked GDrive fetch succeeds with 200
    expect([200, 206]).toContain(res.status);
  });

  it('accepts a valid spt query param even without the header', async () => {
    const spt = generateStorageProxyToken('file-1');
    const res = await GET(
      makeRequest(
        `http://test.local/api/storage/internal-proxy?id=file-1&provider=google_drive&spt=${spt}`,
      ),
    );
    expect([200, 206]).toContain(res.status);
  });

  it('returns 403 for an spt mismatched with fileId', async () => {
    const spt = generateStorageProxyToken('other-file');
    const res = await GET(
      makeRequest(
        `http://test.local/api/storage/internal-proxy?id=file-1&provider=google_drive&spt=${spt}`,
      ),
    );
    expect(res.status).toBe(403);
  });
});
