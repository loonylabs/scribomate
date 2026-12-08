import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { NextRequest } from 'next/server';
import { verifyCronSecret } from '@/lib/api/cron-auth';

/** Minimal NextRequest stub — verifyCronSecret only reads request.headers.get. */
function reqWith(headers: Record<string, string>): NextRequest {
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;
  return {
    headers: { get: (k: string) => lower[k.toLowerCase()] ?? null },
  } as unknown as NextRequest;
}

const SECRET = 'correct-secret';

describe('verifyCronSecret', () => {
  const original = process.env.CRON_SECRET;

  beforeEach(() => {
    process.env.CRON_SECRET = SECRET;
  });
  afterEach(() => {
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  it('accepts the Authorization: Bearer header (Vercel-cron style)', () => {
    expect(verifyCronSecret(reqWith({ Authorization: `Bearer ${SECRET}` }))).toBe(true);
  });

  it('accepts the x-cron-secret header (cron-job.org style)', () => {
    expect(verifyCronSecret(reqWith({ 'x-cron-secret': SECRET }))).toBe(true);
  });

  it('rejects a wrong Bearer token', () => {
    expect(verifyCronSecret(reqWith({ Authorization: 'Bearer nope' }))).toBe(false);
  });

  it('rejects a wrong x-cron-secret', () => {
    expect(verifyCronSecret(reqWith({ 'x-cron-secret': 'nope' }))).toBe(false);
  });

  it('rejects when no auth header is present', () => {
    expect(verifyCronSecret(reqWith({}))).toBe(false);
  });

  it('does not treat a bare Authorization value (no "Bearer ") as the secret', () => {
    expect(verifyCronSecret(reqWith({ Authorization: SECRET }))).toBe(false);
  });

  it('fails closed when CRON_SECRET is not configured', () => {
    delete process.env.CRON_SECRET;
    expect(verifyCronSecret(reqWith({ Authorization: `Bearer ${SECRET}` }))).toBe(false);
    expect(verifyCronSecret(reqWith({ 'x-cron-secret': SECRET }))).toBe(false);
  });
});
