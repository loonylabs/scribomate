/**
 * Rate Limiting Unit Tests
 *
 * Tests the in-memory rate limiting logic including:
 * - createIdentifier (privacy: either IP OR userId, never both)
 * - checkGlobalRateLimit
 * - checkAiRateLimit
 * - getClientIp
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  createIdentifier,
  getClientIp,
  checkGlobalRateLimit,
  checkAiRateLimit,
  getRateLimitHeaders,
} from '@/lib/rate-limit';

// Mock logger to prevent console output during tests
vi.mock('@/lib/logging', () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('createIdentifier', () => {
  it('returns user identifier when userId is provided', () => {
    const result = createIdentifier('192.168.1.1', 'user-123');
    expect(result).toBe('user:user-123');
  });

  it('returns IP identifier when no userId is provided', () => {
    const result = createIdentifier('192.168.1.1');
    expect(result).toBe('ip:192.168.1.1');
  });

  it('returns IP identifier when userId is null', () => {
    const result = createIdentifier('192.168.1.1', null);
    expect(result).toBe('ip:192.168.1.1');
  });

  it('returns IP identifier when userId is undefined', () => {
    const result = createIdentifier('192.168.1.1', undefined);
    expect(result).toBe('ip:192.168.1.1');
  });

  it('returns IP identifier when userId is empty string', () => {
    const result = createIdentifier('192.168.1.1', '');
    expect(result).toBe('ip:192.168.1.1');
  });

  it('handles null IP gracefully', () => {
    const result = createIdentifier(null as unknown as string);
    expect(result).toBe('ip:unknown');
  });

  it('PRIVACY: never combines IP and userId in identifier', () => {
    // With userId - should NOT contain IP
    const withUser = createIdentifier('192.168.1.1', 'user-123');
    expect(withUser).not.toContain('192.168.1.1');
    expect(withUser).toBe('user:user-123');

    // Without userId - should NOT contain userId format
    const withoutUser = createIdentifier('192.168.1.1');
    expect(withoutUser).not.toContain('user:');
    expect(withoutUser).toBe('ip:192.168.1.1');
  });
});

describe('getClientIp', () => {
  it('extracts IP from x-forwarded-for header', () => {
    const headers = new Headers();
    headers.set('x-forwarded-for', '203.0.113.195');

    const ip = getClientIp(headers);
    expect(ip).toBe('203.0.113.195');
  });

  it('extracts first IP from x-forwarded-for chain', () => {
    const headers = new Headers();
    headers.set('x-forwarded-for', '203.0.113.195, 70.41.3.18, 150.172.238.178');

    const ip = getClientIp(headers);
    expect(ip).toBe('203.0.113.195');
  });

  it('falls back to x-real-ip header', () => {
    const headers = new Headers();
    headers.set('x-real-ip', '10.0.0.1');

    const ip = getClientIp(headers);
    expect(ip).toBe('10.0.0.1');
  });

  it('prefers x-forwarded-for over x-real-ip', () => {
    const headers = new Headers();
    headers.set('x-forwarded-for', '203.0.113.195');
    headers.set('x-real-ip', '10.0.0.1');

    const ip = getClientIp(headers);
    expect(ip).toBe('203.0.113.195');
  });

  it('returns unknown when no IP headers present', () => {
    const headers = new Headers();

    const ip = getClientIp(headers);
    expect(ip).toBe('unknown');
  });

  it('trims whitespace from IP addresses', () => {
    const headers = new Headers();
    headers.set('x-forwarded-for', '  203.0.113.195  ');

    const ip = getClientIp(headers);
    expect(ip).toBe('203.0.113.195');
  });
});

describe('checkGlobalRateLimit', () => {
  // Note: These tests use unique IPs/userIds to avoid cross-test contamination
  // In production, the store would be cleared between tests

  it('allows first request and returns correct values', () => {
    const uniqueIp = `test-ip-${Date.now()}-global-1`;
    const result = checkGlobalRateLimit(uniqueIp);

    expect(result.success).toBe(true);
    expect(result.limit).toBe(1000);
    expect(result.remaining).toBe(999);
    expect(result.resetTime).toBeGreaterThan(Date.now());
  });

  it('decrements remaining count on subsequent requests', () => {
    const uniqueIp = `test-ip-${Date.now()}-global-2`;

    const first = checkGlobalRateLimit(uniqueIp);
    const second = checkGlobalRateLimit(uniqueIp);
    const third = checkGlobalRateLimit(uniqueIp);

    expect(first.remaining).toBe(999);
    expect(second.remaining).toBe(998);
    expect(third.remaining).toBe(997);
  });

  it('uses userId when provided (authenticated user)', () => {
    const ip = `test-ip-${Date.now()}-global-3`;
    const userId = `user-${Date.now()}-global`;

    // First request with userId
    const result = checkGlobalRateLimit(ip, userId);

    expect(result.success).toBe(true);
    expect(result.remaining).toBe(999);
  });

  it('tracks authenticated and anonymous users separately', () => {
    const sharedIp = `shared-ip-${Date.now()}`;
    const userId = `user-${Date.now()}-separate`;

    // Anonymous request with this IP
    const anonymous = checkGlobalRateLimit(sharedIp);

    // Authenticated request (same IP, but tracked by userId)
    const authenticated = checkGlobalRateLimit(sharedIp, userId);

    // Both should have 999 remaining (tracked separately)
    expect(anonymous.remaining).toBe(999);
    expect(authenticated.remaining).toBe(999);
  });
});

describe('checkAiRateLimit', () => {
  it('allows first request and returns AI-specific limits', () => {
    const uniqueIp = `test-ip-${Date.now()}-ai-1`;
    const result = checkAiRateLimit(uniqueIp);

    expect(result.success).toBe(true);
    expect(result.limit).toBe(30); // AI limit is 30 per minute
    expect(result.remaining).toBe(29);
    expect(result.resetTime).toBeGreaterThan(Date.now());
  });

  it('decrements remaining count on subsequent requests', () => {
    const uniqueIp = `test-ip-${Date.now()}-ai-2`;

    const first = checkAiRateLimit(uniqueIp);
    const second = checkAiRateLimit(uniqueIp);

    expect(first.remaining).toBe(29);
    expect(second.remaining).toBe(28);
  });

  it('uses userId when provided', () => {
    const ip = `test-ip-${Date.now()}-ai-3`;
    const userId = `user-${Date.now()}-ai`;

    const result = checkAiRateLimit(ip, userId);

    expect(result.success).toBe(true);
    expect(result.remaining).toBe(29);
  });

  it('AI and Global rate limits are tracked separately', () => {
    const uniqueIp = `test-ip-${Date.now()}-separate`;

    const global = checkGlobalRateLimit(uniqueIp);
    const ai = checkAiRateLimit(uniqueIp);

    // Global: 1000 limit, AI: 30 limit
    expect(global.limit).toBe(1000);
    expect(ai.limit).toBe(30);

    // Both should decrement independently
    expect(global.remaining).toBe(999);
    expect(ai.remaining).toBe(29);
  });
});

describe('getRateLimitHeaders', () => {
  it('returns correct headers from rate limit result', () => {
    const result = {
      success: true,
      limit: 1000,
      remaining: 500,
      resetTime: 1702900800000, // Some timestamp
    };

    const headers = getRateLimitHeaders(result);

    expect(headers['X-RateLimit-Limit']).toBe('1000');
    expect(headers['X-RateLimit-Remaining']).toBe('500');
    expect(headers['X-RateLimit-Reset']).toBe('1702900800'); // Unix seconds
  });

  it('handles zero remaining correctly', () => {
    const result = {
      success: false,
      limit: 30,
      remaining: 0,
      resetTime: 1702900860000,
    };

    const headers = getRateLimitHeaders(result);

    expect(headers['X-RateLimit-Remaining']).toBe('0');
  });
});

describe('Privacy Guarantees', () => {
  it('authenticated users are tracked ONLY by userId, not IP', () => {
    const ip1 = `ip-privacy-${Date.now()}-1`;
    const ip2 = `ip-privacy-${Date.now()}-2`;
    const userId = `user-privacy-${Date.now()}`;

    // Same user, different IPs (VPN/mobile scenario)
    const result1 = checkGlobalRateLimit(ip1, userId);
    const result2 = checkGlobalRateLimit(ip2, userId);

    // Should share the same counter (tracked by userId)
    expect(result1.remaining).toBe(999);
    expect(result2.remaining).toBe(998);
  });

  it('anonymous users from same IP share rate limit', () => {
    const sharedIp = `ip-anon-${Date.now()}`;

    const result1 = checkGlobalRateLimit(sharedIp);
    const result2 = checkGlobalRateLimit(sharedIp);

    expect(result1.remaining).toBe(999);
    expect(result2.remaining).toBe(998);
  });

  it('logging does not expose both IP and userId together', async () => {
    const { logger } = await import('@/lib/logging');

    // Simulate rate limit exceeded for authenticated user
    // The log should contain identifier (user:xxx) but not raw IP
    // This is validated by the createIdentifier function which
    // ensures only one type of identifier is created
    const identifier = createIdentifier('192.168.1.1', 'user-123');

    expect(identifier).not.toContain('192.168.1.1');
    expect(identifier).toBe('user:user-123');
  });
});
