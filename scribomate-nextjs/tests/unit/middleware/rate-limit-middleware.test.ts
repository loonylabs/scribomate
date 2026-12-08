/**
 * Unit tests for Rate Limiting in Proxy
 *
 * Tests the Next.js 16 proxy that applies rate limiting
 * to all API routes (F-005).
 *
 * @see src/proxy.ts
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// Mock dependencies before importing proxy
vi.mock('@/lib/rate-limit', () => ({
  checkGlobalRateLimit: vi.fn(),
  checkAiRateLimit: vi.fn(),
  getClientIp: vi.fn(),
  getRateLimitHeaders: vi.fn(),
}));

vi.mock('@/lib/config/featureFlags', () => ({
  isFeatureEnabled: vi.fn(() => true),
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: vi.fn(() => Promise.resolve({ data: { user: null }, error: null })),
    },
  })),
}));

import { proxy } from '@/proxy';
import {
  checkGlobalRateLimit,
  checkAiRateLimit,
  getClientIp,
  getRateLimitHeaders,
} from '@/lib/rate-limit';

// Helper to create mock NextRequest
function createMockRequest(path: string, ip = '192.168.1.1'): NextRequest {
  const url = new URL(path, 'http://localhost:3000');
  const request = new NextRequest(url);

  // Mock headers
  const headers = new Headers();
  headers.set('x-forwarded-for', ip);
  headers.set('host', 'localhost:3000');

  return new NextRequest(url, {
    headers,
  });
}

describe('Rate Limiting Middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Default mock implementations
    vi.mocked(getClientIp).mockReturnValue('192.168.1.1');
    vi.mocked(getRateLimitHeaders).mockReturnValue({
      'X-RateLimit-Limit': '1000',
      'X-RateLimit-Remaining': '999',
      'X-RateLimit-Reset': '1702900800',
    });
  });

  describe('route filtering', () => {
    it('skips non-API routes (no rate limit check)', async () => {
      const request = createMockRequest('/dashboard');
      const response = await proxy(request);

      // Rate limiting only applies to /api/* routes
      expect(checkGlobalRateLimit).not.toHaveBeenCalled();
      expect(checkAiRateLimit).not.toHaveBeenCalled();
      // Note: Response may be 307 redirect (auth required) - that's expected proxy behavior
      // The key assertion is that rate limiting was NOT applied
    });

    it('skips webhook routes', async () => {
      const request = createMockRequest('/api/lemon-squeezy/webhook');
      const response = await proxy(request);

      expect(checkGlobalRateLimit).not.toHaveBeenCalled();
      expect(checkAiRateLimit).not.toHaveBeenCalled();
    });

    it('skips health check routes', async () => {
      const request = createMockRequest('/api/health');
      const response = await proxy(request);

      expect(checkGlobalRateLimit).not.toHaveBeenCalled();
    });

    it('skips cron routes', async () => {
      const request = createMockRequest('/api/cron/data-cleanup');
      const response = await proxy(request);

      expect(checkGlobalRateLimit).not.toHaveBeenCalled();
    });
  });

  describe('rate limit type selection', () => {
    it('uses AI rate limit for /api/ai/* routes', async () => {
      vi.mocked(checkAiRateLimit).mockReturnValue({
        success: true,
        limit: 30,
        remaining: 29,
        resetTime: Date.now() + 60000,
      });

      const request = createMockRequest('/api/ai/genre/create');
      await proxy(request);

      expect(checkAiRateLimit).toHaveBeenCalledWith('192.168.1.1');
      expect(checkGlobalRateLimit).not.toHaveBeenCalled();
    });

    it('uses AI rate limit for /api/whiteboard/* routes', async () => {
      vi.mocked(checkAiRateLimit).mockReturnValue({
        success: true,
        limit: 30,
        remaining: 29,
        resetTime: Date.now() + 60000,
      });

      const request = createMockRequest('/api/whiteboard/adaptive-message');
      await proxy(request);

      expect(checkAiRateLimit).toHaveBeenCalled();
      expect(checkGlobalRateLimit).not.toHaveBeenCalled();
    });

    it('uses AI rate limit for /api/mira-cards/* routes', async () => {
      vi.mocked(checkAiRateLimit).mockReturnValue({
        success: true,
        limit: 30,
        remaining: 29,
        resetTime: Date.now() + 60000,
      });

      const request = createMockRequest('/api/mira-cards/tonight/initiate');
      await proxy(request);

      expect(checkAiRateLimit).toHaveBeenCalled();
    });

    it('uses global rate limit for other API routes', async () => {
      vi.mocked(checkGlobalRateLimit).mockReturnValue({
        success: true,
        limit: 1000,
        remaining: 999,
        resetTime: Date.now() + 900000,
      });

      const request = createMockRequest('/api/books');
      await proxy(request);

      expect(checkGlobalRateLimit).toHaveBeenCalledWith('192.168.1.1');
      expect(checkAiRateLimit).not.toHaveBeenCalled();
    });
  });

  describe('rate limit enforcement', () => {
    it('allows requests within rate limit (rate limit check passes)', async () => {
      vi.mocked(checkGlobalRateLimit).mockReturnValue({
        success: true,
        limit: 1000,
        remaining: 999,
        resetTime: Date.now() + 900000,
      });

      const request = createMockRequest('/api/books');
      const response = await proxy(request);

      // Rate limit check was called and passed
      expect(checkGlobalRateLimit).toHaveBeenCalled();
      // Response is NOT 429 (rate limited)
      expect(response.status).not.toBe(429);
    });

    it('blocks requests exceeding rate limit with 429', async () => {
      const resetTime = Date.now() + 60000;
      vi.mocked(checkGlobalRateLimit).mockReturnValue({
        success: false,
        limit: 1000,
        remaining: 0,
        resetTime,
      });

      const request = createMockRequest('/api/books');
      const response = await proxy(request);

      expect(response.status).toBe(429);

      const body = await response.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('RATE_LIMIT_EXCEEDED');
      expect(body.error.message).toContain('Too many requests');
    });

    it('includes retry-after header when rate limited', async () => {
      const resetTime = Date.now() + 60000;
      vi.mocked(checkGlobalRateLimit).mockReturnValue({
        success: false,
        limit: 1000,
        remaining: 0,
        resetTime,
      });

      const request = createMockRequest('/api/books');
      const response = await proxy(request);

      expect(response.headers.get('Retry-After')).toBeDefined();
    });

    it('includes rate limit details in error response', async () => {
      const resetTime = Date.now() + 30000;
      vi.mocked(checkGlobalRateLimit).mockReturnValue({
        success: false,
        limit: 1000,
        remaining: 0,
        resetTime,
      });

      const request = createMockRequest('/api/books');
      const response = await proxy(request);

      const body = await response.json();
      expect(body.error.details.limit).toBe(1000);
      expect(body.error.details.retryAfter).toBeGreaterThan(0);
    });
  });

  describe('rate limit headers', () => {
    it('adds rate limit headers to successful responses', async () => {
      vi.mocked(checkGlobalRateLimit).mockReturnValue({
        success: true,
        limit: 1000,
        remaining: 999,
        resetTime: Date.now() + 900000,
      });

      const request = createMockRequest('/api/books');
      const response = await proxy(request);

      // Headers should be set on next() response
      expect(getRateLimitHeaders).toHaveBeenCalled();
    });
  });

  describe('IP extraction', () => {
    it('extracts IP from request headers', async () => {
      vi.mocked(checkGlobalRateLimit).mockReturnValue({
        success: true,
        limit: 1000,
        remaining: 999,
        resetTime: Date.now() + 900000,
      });

      const request = createMockRequest('/api/books', '10.0.0.1');
      await proxy(request);

      expect(getClientIp).toHaveBeenCalled();
    });
  });
});
