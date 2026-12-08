/**
 * Environment Configuration Tests
 *
 * Tests environment detection utilities for local vs cloud Supabase.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('environment.config', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('isLocalSupabase', () => {
    it('returns true for local Supabase URL (127.0.0.1)', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';

      const { isLocalSupabase } = await import('@/lib/config/environment.config');
      expect(isLocalSupabase()).toBe(true);
    });

    it('returns false for cloud Supabase URL', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://abcdefghijklmnopqrst.supabase.co';

      const { isLocalSupabase } = await import('@/lib/config/environment.config');
      expect(isLocalSupabase()).toBe(false);
    });

    it('returns false when NEXT_PUBLIC_SUPABASE_URL is undefined', async () => {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;

      const { isLocalSupabase } = await import('@/lib/config/environment.config');
      expect(isLocalSupabase()).toBe(false);
    });

    it('returns false for empty NEXT_PUBLIC_SUPABASE_URL', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = '';

      const { isLocalSupabase } = await import('@/lib/config/environment.config');
      expect(isLocalSupabase()).toBe(false);
    });
  });

  describe('isDevelopment', () => {
    it('returns true when NODE_ENV is development', async () => {
      vi.stubEnv('NODE_ENV', 'development');

      const { isDevelopment } = await import('@/lib/config/environment.config');
      expect(isDevelopment()).toBe(true);
    });

    it('returns false when NODE_ENV is production', async () => {
      vi.stubEnv('NODE_ENV', 'production');

      const { isDevelopment } = await import('@/lib/config/environment.config');
      expect(isDevelopment()).toBe(false);
    });

    it('returns false when NODE_ENV is test', async () => {
      vi.stubEnv('NODE_ENV', 'test');

      const { isDevelopment } = await import('@/lib/config/environment.config');
      expect(isDevelopment()).toBe(false);
    });
  });

  describe('isProduction', () => {
    it('returns true when NODE_ENV is production', async () => {
      vi.stubEnv('NODE_ENV', 'production');

      const { isProduction } = await import('@/lib/config/environment.config');
      expect(isProduction()).toBe(true);
    });

    it('returns false when NODE_ENV is development', async () => {
      vi.stubEnv('NODE_ENV', 'development');

      const { isProduction } = await import('@/lib/config/environment.config');
      expect(isProduction()).toBe(false);
    });
  });

  describe('ENV object', () => {
    it('contains all environment flags', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
      vi.stubEnv('NODE_ENV', 'development');

      const { ENV } = await import('@/lib/config/environment.config');

      expect(ENV).toHaveProperty('isLocalSupabase');
      expect(ENV).toHaveProperty('isDevelopment');
      expect(ENV).toHaveProperty('isProduction');
      expect(ENV).toHaveProperty('supabaseUrl');
    });

    it('reflects local development environment correctly', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
      vi.stubEnv('NODE_ENV', 'development');

      const { ENV } = await import('@/lib/config/environment.config');

      expect(ENV.isLocalSupabase).toBe(true);
      expect(ENV.isDevelopment).toBe(true);
      expect(ENV.isProduction).toBe(false);
      expect(ENV.supabaseUrl).toBe('http://127.0.0.1:54321');
    });

    it('reflects cloud production environment correctly', async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://abcdefghijklmnopqrst.supabase.co';
      vi.stubEnv('NODE_ENV', 'production');

      const { ENV } = await import('@/lib/config/environment.config');

      expect(ENV.isLocalSupabase).toBe(false);
      expect(ENV.isDevelopment).toBe(false);
      expect(ENV.isProduction).toBe(true);
    });
  });
});
