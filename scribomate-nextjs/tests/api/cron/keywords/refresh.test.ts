/**
 * POST /api/cron/keywords/refresh — Story kwi04.
 *
 * Focus on the auth/contract layer, not the refresh mechanics
 * (refreshService has its own unit tests). We stub `runRefresh` so
 * we can assert on what the route DOES with the result, not WHAT
 * it computes.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { mockRunRefresh } = vi.hoisted(() => ({
  mockRunRefresh: vi.fn(),
}));

// Keep the real ConcurrentRunError class so `instanceof` works in the route.
vi.mock('@/lib/keyword-intelligence/refreshService', async () => {
  const actual = await vi.importActual<typeof import('@/lib/keyword-intelligence/refreshService')>(
    '@/lib/keyword-intelligence/refreshService'
  );
  return {
    ...actual,
    runRefresh: mockRunRefresh,
  };
});

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { POST } from '@/app/api/cron/keywords/refresh/route';
import { ConcurrentRunError } from '@/lib/keyword-intelligence/refreshService';

const ORIGINAL_ENV = { ...process.env };

function buildRequest(options: { secret?: string | null; body?: unknown } = {}): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.secret) headers['x-cron-secret'] = options.secret;
  return new Request('http://localhost/api/cron/keywords/refresh', {
    method: 'POST',
    headers,
    body: JSON.stringify(options.body ?? {}),
  });
}

describe('POST /api/cron/keywords/refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = 'correct-secret';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...ORIGINAL_ENV };
  });

  it('returns 401 when x-cron-secret header is missing', async () => {
    const res = await POST(buildRequest({ secret: null }) as never);
    expect(res.status).toBe(401);
    expect(mockRunRefresh).not.toHaveBeenCalled();
  });

  it('returns 401 when x-cron-secret does not match', async () => {
    const res = await POST(buildRequest({ secret: 'wrong' }) as never);
    expect(res.status).toBe(401);
    expect(mockRunRefresh).not.toHaveBeenCalled();
  });

  it('returns 401 when CRON_SECRET env var is not configured (fail-closed)', async () => {
    delete process.env.CRON_SECRET;
    const res = await POST(buildRequest({ secret: 'anything' }) as never);
    expect(res.status).toBe(401);
    expect(mockRunRefresh).not.toHaveBeenCalled();
  });

  it('returns 400 on invalid body (limit out of range)', async () => {
    const res = await POST(
      buildRequest({ secret: 'correct-secret', body: { limit: 10000 } }) as never
    );
    expect(res.status).toBe(400);
    expect(mockRunRefresh).not.toHaveBeenCalled();
  });

  it('passes limit + trigger + staleHours through to runRefresh', async () => {
    mockRunRefresh.mockResolvedValue({
      runId: 'rid',
      processed: 5,
      failed: 0,
      durationMs: 123,
      status: 'success' as const,
      timedOut: false,
    });

    const res = await POST(
      buildRequest({
        secret: 'correct-secret',
        body: { limit: 50, trigger: 'manual', staleHours: 12 },
      }) as never
    );
    expect(res.status).toBe(200);
    expect(mockRunRefresh).toHaveBeenCalledWith({
      trigger: 'manual',
      limit: 50,
      staleHours: 12,
    });
    const body = await res.json();
    expect(body.runId).toBe('rid');
    expect(body.processed).toBe(5);
  });

  it('defaults trigger to "cron" when not provided', async () => {
    mockRunRefresh.mockResolvedValue({
      runId: 'rid',
      processed: 0,
      failed: 0,
      durationMs: 0,
      status: 'success' as const,
      timedOut: false,
    });

    await POST(buildRequest({ secret: 'correct-secret', body: {} }) as never);
    expect(mockRunRefresh).toHaveBeenCalledWith({
      trigger: 'cron',
      limit: undefined,
      staleHours: undefined,
    });
  });

  it('returns 409 on concurrent run', async () => {
    mockRunRefresh.mockRejectedValue(new ConcurrentRunError());

    const res = await POST(buildRequest({ secret: 'correct-secret' }) as never);
    expect(res.status).toBe(409);
  });

  it('returns 500 on unexpected service error', async () => {
    mockRunRefresh.mockRejectedValue(new Error('boom'));

    const res = await POST(buildRequest({ secret: 'correct-secret' }) as never);
    expect(res.status).toBe(500);
  });
});
