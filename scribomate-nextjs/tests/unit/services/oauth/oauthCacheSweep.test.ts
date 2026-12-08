import { describe, it, expect, beforeEach } from 'vitest';
import {
  tokenValidationCache,
  scopeCheckCache,
  sweepExpiredOAuthCaches,
} from '@/lib/services/oauth/oauthTokenStorage.service';

describe('sweepExpiredOAuthCaches', () => {
  beforeEach(() => {
    tokenValidationCache.clear();
    scopeCheckCache.clear();
  });

  it('keeps valid entries and removes expired ones', () => {
    const now = 1_000_000;
    tokenValidationCache.set('valid', now + 60_000); // validUntil in the future
    tokenValidationCache.set('expired', now - 1); // validUntil in the past
    scopeCheckCache.set('scopeValid', { hasScope: true, validUntil: now + 60_000 });
    scopeCheckCache.set('scopeExpired', { hasScope: true, validUntil: now - 1 });

    const evicted = sweepExpiredOAuthCaches(now);

    expect(evicted).toBe(2);
    expect(tokenValidationCache.has('valid')).toBe(true);
    expect(tokenValidationCache.has('expired')).toBe(false);
    expect(scopeCheckCache.has('scopeValid')).toBe(true);
    expect(scopeCheckCache.has('scopeExpired')).toBe(false);
  });

  it('evicts scopeCheckCache entries — regression: it previously had NO eviction', () => {
    const now = 2_000_000;
    scopeCheckCache.set('stale', { hasScope: false, validUntil: now - 10 });
    expect(sweepExpiredOAuthCaches(now)).toBe(1);
    expect(scopeCheckCache.size).toBe(0);
  });

  it('is a no-op when everything is still valid', () => {
    const now = 3_000_000;
    tokenValidationCache.set('a', now + 10_000);
    scopeCheckCache.set('b', { hasScope: true, validUntil: now + 10_000 });
    expect(sweepExpiredOAuthCaches(now)).toBe(0);
    expect(tokenValidationCache.size).toBe(1);
    expect(scopeCheckCache.size).toBe(1);
  });
});
