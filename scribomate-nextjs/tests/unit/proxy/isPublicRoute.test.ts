/**
 * Unit tests for isPublicRoute in proxy.ts
 *
 * @since Story uf01: Public Route Access & Content Navigation
 * @updated Story cms05: Removed /showcase and /api/books/public, added /api/cms
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAllowedHost, isPublicRoute } from '@/proxy';

describe('isPublicRoute', () => {
  describe('public content routes', () => {
    it.each([
      '/channels',
      '/channels/classics',
      '/channels/classics/sherlock-holmes',
      '/channels/kids/traumfee-lila',
      '/faq',
      '/credit-promo',
    ])('should treat %s as public', (path) => {
      expect(isPublicRoute(path)).toBe(true);
    });
  });

  describe('public API routes', () => {
    it.each([
      '/api/cms',
      '/api/cms/channels',
      '/api/cms/channels/kids/books',
      '/api/auth',
      '/api/auth/callback',
      '/api/storage/proxy',
    ])('should treat %s as public', (path) => {
      expect(isPublicRoute(path)).toBe(true);
    });
  });

  describe('existing public routes', () => {
    it.each([
      '/',
      '/login',
      '/register',
      '/auth',
      '/auth/callback',
      '/legal',
      '/pricing',
    ])('should treat %s as public', (path) => {
      expect(isPublicRoute(path)).toBe(true);
    });
  });

  describe('removed routes are no longer public', () => {
    it.each([
      '/showcase',
      '/showcase/my-book-slug',
      '/api/showcase',
      '/api/books/public',
    ])('should treat %s as protected (removed)', (path) => {
      expect(isPublicRoute(path)).toBe(false);
    });
  });

  describe('protected routes (must NOT be public)', () => {
    it.each([
      '/book-creator',
      '/section-creator',
      '/whiteboard',
      '/story-spark',
      '/settings',
      '/admin',
      '/api/ai/genre/create',
      '/api/whiteboard/conversation',
      '/api/books',
      '/dashboard',
    ])('should treat %s as protected', (path) => {
      expect(isPublicRoute(path)).toBe(false);
    });
  });

  describe('locale-prefixed (en) routes inherit publicness from stripped path', () => {
    it.each([
      '/en',
      '/en/pricing',
      '/en/faq',
      '/en/blog',
      '/en/blog/personalized-stories',
      '/en/blog/personalized-stories/some-post',
      '/en/legal',
      '/en/legal/privacy',
      '/en/channels',
      '/en/channels/classics',
      '/en/credit-promo',
    ])('should treat %s as public', (path) => {
      expect(isPublicRoute(path)).toBe(true);
    });

    it.each([
      // There is no /en/dashboard page → stays protected
      '/en/dashboard',
      '/en/admin',
      '/en/settings',
    ])('should treat %s as protected', (path) => {
      expect(isPublicRoute(path)).toBe(false);
    });
  });
});

describe('isAllowedHost (SSRF defense-in-depth)', () => {
  describe('allowed hosts', () => {
    it.each([
      'scribomate.ai',
      'localhost',
      'localhost:3000',
      'localhost:9999',
      '127.0.0.1',
      '127.0.0.1:3000',
      '[::1]',
      'preview-1234.up.railway.app',
      'feat-example.up.railway.app',
    ])('should allow %s', (host) => {
      expect(isAllowedHost(host)).toBe(true);
    });
  });

  describe('rejected hosts (SSRF attempts)', () => {
    it.each([
      // External targets — classic open-proxy abuse
      'example.com',
      'attacker.com',
      'example.com:443',
      // Cloud-metadata endpoints (would expose service-account creds)
      '169.254.169.254',
      'metadata.google.internal',
      // Internal-network probing
      '127.0.0.1.attacker.com',
      'postgres-internal:5432',
      'redis:6379',
      // Lookalikes / subdomain-confusion
      'scribomate.ai.attacker.com',
      'evil-scribomate.ai',
      'fake-up.railway.app',
      // Empty / malformed
      '',
      ' ',
    ])('should reject %s', (host) => {
      expect(isAllowedHost(host)).toBe(false);
    });
  });

  describe('ngrok tunnel hosts (dev-only)', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each([
      'your-tunnel.ngrok-free.dev',
      'abc123.ngrok-free.app',
      'my-tunnel.ngrok.io',
      'sample.ngrok.app',
    ])('allows %s outside production', (host) => {
      vi.stubEnv('NODE_ENV', 'development');
      expect(isAllowedHost(host)).toBe(true);
    });

    it.each([
      'your-tunnel.ngrok-free.dev',
      'abc123.ngrok-free.app',
      'my-tunnel.ngrok.io',
      'sample.ngrok.app',
    ])('rejects %s in production (SSRF guard intact)', (host) => {
      vi.stubEnv('NODE_ENV', 'production');
      expect(isAllowedHost(host)).toBe(false);
    });

    it('rejects ngrok lookalike suffixes even in dev', () => {
      vi.stubEnv('NODE_ENV', 'development');
      expect(isAllowedHost('evil.ngrok-free.app.attacker.com')).toBe(false);
    });
  });
});
