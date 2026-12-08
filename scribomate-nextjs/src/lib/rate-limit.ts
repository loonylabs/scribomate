/**
 * In-Memory Rate Limiting for Next.js
 *
 * Migrated from Express backend (express-rate-limit)
 * Uses sliding window algorithm with hybrid IP + User-ID tracking
 *
 * Config: 1000 requests per 15 minutes (same as Express)
 *
 * Note: This works for single-instance deployments (Railway).
 * For multi-instance, use Redis (Upstash) instead.
 */

import { logger } from './logging';

// Configuration (matching Express backend)
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_REQUESTS = 1000; // requests per window

// Stricter limits for expensive operations
const AI_WINDOW_MS = 60 * 1000; // 1 minute
const AI_MAX_REQUESTS = 30; // AI calls per minute (prevents cost explosion)

interface RateLimitRecord {
  count: number;
  windowStart: number;
}

// In-memory stores
const globalStore = new Map<string, RateLimitRecord>();
const aiStore = new Map<string, RateLimitRecord>();

// Cleanup old entries every 5 minutes to prevent memory leak
const CLEANUP_INTERVAL = 5 * 60 * 1000;

function cleanupStore(store: Map<string, RateLimitRecord>, windowMs: number) {
  const now = Date.now();
  for (const [key, record] of store.entries()) {
    if (now - record.windowStart > windowMs) {
      store.delete(key);
    }
  }
}

// Start cleanup interval — `unref()`'d (never keeps the process alive) +
// guarded against duplicate registration under HMR / multi-evaluation.
declare global {
  // eslint-disable-next-line no-var
  var __rateLimitCleanupTimer: ReturnType<typeof setInterval> | undefined;
}
if (typeof setInterval !== 'undefined' && !globalThis.__rateLimitCleanupTimer) {
  const timer = setInterval(() => {
    cleanupStore(globalStore, WINDOW_MS);
    cleanupStore(aiStore, AI_WINDOW_MS);
  }, CLEANUP_INTERVAL);
  timer.unref?.();
  globalThis.__rateLimitCleanupTimer = timer;
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  resetTime: number; // Unix timestamp when window resets
}

/**
 * Check rate limit for a given identifier
 */
function checkLimit(
  store: Map<string, RateLimitRecord>,
  identifier: string,
  windowMs: number,
  maxRequests: number
): RateLimitResult {
  const now = Date.now();
  const record = store.get(identifier);

  // New window or expired window
  if (!record || now - record.windowStart > windowMs) {
    store.set(identifier, { count: 1, windowStart: now });
    return {
      success: true,
      limit: maxRequests,
      remaining: maxRequests - 1,
      resetTime: now + windowMs,
    };
  }

  // Within window
  if (record.count >= maxRequests) {
    return {
      success: false,
      limit: maxRequests,
      remaining: 0,
      resetTime: record.windowStart + windowMs,
    };
  }

  // Increment counter
  record.count++;
  return {
    success: true,
    limit: maxRequests,
    remaining: maxRequests - record.count,
    resetTime: record.windowStart + windowMs,
  };
}

/**
 * Create identifier from IP and optional User ID
 * Format: "ip:1.2.3.4" or "user:uuid"
 */
export function createIdentifier(ip: string | null, userId?: string | null): string {
  // Prefer user ID if available (more accurate for logged-in users)
  if (userId) {
    return `user:${userId}`;
  }
  // Fallback to IP
  return `ip:${ip || 'unknown'}`;
}

/**
 * Extract IP from request headers
 */
export function getClientIp(headers: Headers): string {
  // Railway/Proxy headers
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    // Take first IP (client IP)
    return forwarded.split(',')[0].trim();
  }

  const realIp = headers.get('x-real-ip');
  if (realIp) {
    return realIp;
  }

  return 'unknown';
}

/**
 * Global rate limit check (1000 req / 15 min)
 * Use for all API routes
 */
export function checkGlobalRateLimit(ip: string, userId?: string | null): RateLimitResult {
  const identifier = createIdentifier(ip, userId);
  const result = checkLimit(globalStore, identifier, WINDOW_MS, MAX_REQUESTS);

  if (!result.success) {
    logger.warn('Global rate limit exceeded', {
      context: 'RateLimit',
      metadata: { identifier, limit: MAX_REQUESTS, windowMs: WINDOW_MS },
    });
  }

  return result;
}

/**
 * AI-specific rate limit check (30 req / 1 min)
 * Use for /api/ai/* routes to prevent cost explosion
 */
export function checkAiRateLimit(ip: string, userId?: string | null): RateLimitResult {
  const identifier = createIdentifier(ip, userId);
  const result = checkLimit(aiStore, identifier, AI_WINDOW_MS, AI_MAX_REQUESTS);

  if (!result.success) {
    logger.warn('AI rate limit exceeded', {
      context: 'RateLimit',
      metadata: { identifier, limit: AI_MAX_REQUESTS, windowMs: AI_WINDOW_MS },
    });
  }

  return result;
}

/**
 * Get rate limit headers for response
 */
export function getRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': result.limit.toString(),
    'X-RateLimit-Remaining': result.remaining.toString(),
    'X-RateLimit-Reset': Math.ceil(result.resetTime / 1000).toString(),
  };
}

/**
 * Get current store sizes (for monitoring/debugging)
 */
export function getRateLimitStats() {
  return {
    globalStoreSize: globalStore.size,
    aiStoreSize: aiStore.size,
  };
}
