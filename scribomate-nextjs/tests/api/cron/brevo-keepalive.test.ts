/**
 * Monthly keep-alive mail, so Brevo does not deactivate the API key after
 * three months without activity (notice received 2026-12-01).
 *
 * What matters: an unauthenticated caller can never trigger a send, a failed
 * send is reported as an error (not 200), and the mail goes to the sender's own
 * address — never to a customer.
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/email/brevo.client', () => ({
  sendTransactionalEmail: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.stubEnv('CRON_SECRET', 'test-secret');
vi.stubEnv('BREVO_SENDER_EMAIL', 'noreply@example.test');

import { POST } from '@/app/api/cron/brevo-keepalive/route';
import { sendTransactionalEmail } from '@/lib/email/brevo.client';

function createRequest(authHeader?: string): NextRequest {
  const headers = new Headers();
  if (authHeader) headers.set('authorization', authHeader);
  return new NextRequest('http://localhost:3000/api/cron/brevo-keepalive', {
    method: 'POST',
    headers,
  });
}

describe('POST /api/cron/brevo-keepalive', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('rejects a wrong secret without sending', async () => {
    const response = await POST(createRequest('Bearer nope'));
    expect(response.status).toBe(401);
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });

  test('rejects a missing authorization header without sending', async () => {
    const response = await POST(createRequest());
    expect(response.status).toBe(401);
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });

  test('sends one mail to the sender address and reports success', async () => {
    vi.mocked(sendTransactionalEmail).mockResolvedValue({ ok: true, messageId: 'm1' });

    const response = await POST(createRequest('Bearer test-secret'));

    expect(response.status).toBe(200);
    expect(sendTransactionalEmail).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendTransactionalEmail).mock.calls[0][0]).toMatchObject({
      to: { email: 'noreply@example.test' },
      tag: 'keepalive',
    });
    await expect(response.json()).resolves.toMatchObject({ success: true, messageId: 'm1' });
  });

  test('reports a failed send instead of answering 200', async () => {
    vi.mocked(sendTransactionalEmail).mockResolvedValue({
      ok: false,
      reason: 'request_failed',
      detail: 'HTTP 401',
    });

    const response = await POST(createRequest('Bearer test-secret'));

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toMatchObject({ success: false, detail: 'HTTP 401' });
  });
});
