import { describe, it, expect, afterEach } from 'vitest';
import {
  isFeatureEnabled,
  getAllFeatureFlags,
  FEATURE_FLAGS,
  type FeatureFlag,
} from '@/lib/config/featureFlags';

describe('featureFlags', () => {
  describe('isFeatureEnabled', () => {
    it('returns false for disabled features (monthlyFeature)', () => {
      expect(isFeatureEnabled('monthlyFeature')).toBe(false);
    });

    it('returns true for enabled features (publicBooks)', () => {
      expect(isFeatureEnabled('publicBooks')).toBe(true);
    });

    it('returns false for unknown flag names', () => {
      // Type cast to test runtime behavior with invalid flag
      expect(isFeatureEnabled('unknownFlag' as FeatureFlag)).toBe(false);
    });
  });

  describe('isFeatureEnabled — env override (livePaymentsEnabled)', () => {
    const ENV_KEY = 'NEXT_PUBLIC_PAYMENTS_LIVE';
    const original = process.env[ENV_KEY];

    afterEach(() => {
      if (original === undefined) delete process.env[ENV_KEY];
      else process.env[ENV_KEY] = original;
    });

    it('falls back to the static default (false) when the env var is unset', () => {
      delete process.env[ENV_KEY];
      expect(isFeatureEnabled('livePaymentsEnabled')).toBe(false);
    });

    it('returns true when the env override is "true"', () => {
      process.env[ENV_KEY] = 'true';
      expect(isFeatureEnabled('livePaymentsEnabled')).toBe(true);
    });

    it('returns false when the env override is "false" (override wins over default)', () => {
      process.env[ENV_KEY] = 'false';
      expect(isFeatureEnabled('livePaymentsEnabled')).toBe(false);
    });

    it('ignores an empty env value and uses the static default', () => {
      process.env[ENV_KEY] = '';
      expect(isFeatureEnabled('livePaymentsEnabled')).toBe(false);
    });
  });

  describe('isFeatureEnabled — env override (passwordLogin)', () => {
    const ENV_KEY = 'NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN';
    const original = process.env[ENV_KEY];

    afterEach(() => {
      if (original === undefined) delete process.env[ENV_KEY];
      else process.env[ENV_KEY] = original;
    });

    it('is off when the env var is unset (hosted builds stay Google-only)', () => {
      delete process.env[ENV_KEY];
      expect(isFeatureEnabled('passwordLogin')).toBe(false);
    });

    it('is off for an empty value', () => {
      process.env[ENV_KEY] = '';
      expect(isFeatureEnabled('passwordLogin')).toBe(false);
    });

    it('is off for "false"', () => {
      process.env[ENV_KEY] = 'false';
      expect(isFeatureEnabled('passwordLogin')).toBe(false);
    });

    it('is on for "true"', () => {
      process.env[ENV_KEY] = 'true';
      expect(isFeatureEnabled('passwordLogin')).toBe(true);
    });

    it('defaults to off in the static table', () => {
      expect(FEATURE_FLAGS.passwordLogin.enabled).toBe(false);
    });
  });

  describe('getAllFeatureFlags', () => {
    it('returns all feature flags', () => {
      const flags = getAllFeatureFlags();
      expect(flags).toHaveProperty('publicBooks');
      expect(flags).toHaveProperty('monthlyFeature');
      expect(flags).toHaveProperty('livePaymentsEnabled');
    });

    it('returns flags with correct structure', () => {
      const flags = getAllFeatureFlags();
      expect(flags.monthlyFeature).toEqual({
        enabled: false,
        description: expect.any(String),
      });
    });

    it('returns the same reference as FEATURE_FLAGS', () => {
      const flags = getAllFeatureFlags();
      expect(flags).toBe(FEATURE_FLAGS);
    });
  });

  describe('FEATURE_FLAGS', () => {
    it('has publicBooks enabled by default', () => {
      expect(FEATURE_FLAGS.publicBooks.enabled).toBe(true);
    });

    it('has monthlyFeature disabled by default', () => {
      expect(FEATURE_FLAGS.monthlyFeature.enabled).toBe(false);
    });

    it('has livePaymentsEnabled disabled by default', () => {
      expect(FEATURE_FLAGS.livePaymentsEnabled.enabled).toBe(false);
    });

    it('all flags have descriptions', () => {
      Object.values(FEATURE_FLAGS).forEach((flag) => {
        expect(flag.description).toBeTruthy();
        expect(typeof flag.description).toBe('string');
      });
    });
  });
});
