/**
 * The cron trigger for retrying undelivered order confirmations.
 *
 * The sweep itself is covered in tests/unit/email/retryPendingConfirmations —
 * what matters here is that an unauthenticated caller can never start it, and
 * that the route reports a sweep that blew up rather than answering 200.
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/email/retryPendingConfirmations', () => ({
  retryPendingConfirmations: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.stubEnv('EMAIL_RETRY_CRON_SECRET', 'test-secret');

import { POST } from '@/app/api/system/order-confirmations/retry/route';
import { retryPendingConfirmations } from '@/lib/email/retryPendingConfirmations';

function createRequest(authHeader?: string): NextRequest {
  const headers = new Headers();
  if (authHeader) headers.set('authorization', authHeader);
  return new NextRequest('http://localhost:3000/api/system/order-confirmations/retry', {
    method: 'POST',
    headers,
  });
}

describe('POST /api/system/order-confirmations/retry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('rejects a wrong secret', async () => {
    const response = await POST(createRequest('Bearer nope'));
    expect(response.status).toBe(401);
    expect(retryPendingConfirmations).not.toHaveBeenCalled();
  });

  test('rejects a missing authorization header', async () => {
    const response = await POST(createRequest());
    expect(response.status).toBe(401);
    expect(retryPendingConfirmations).not.toHaveBeenCalled();
  });

  test('runs the sweep and returns its counts', async () => {
    vi.mocked(retryPendingConfirmations).mockResolvedValue({
      candidates: 3,
      due: 2,
      sent: 1,
      stillFailing: 1,
    });

    const response = await POST(createRequest('Bearer test-secret'));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      due: 2,
      sent: 1,
      stillFailing: 1,
    });
  });

  test('reports a sweep that threw instead of answering 200', async () => {
    vi.mocked(retryPendingConfirmations).mockRejectedValue(new Error('db down'));

    const response = await POST(createRequest('Bearer test-secret'));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ success: false });
  });
});
