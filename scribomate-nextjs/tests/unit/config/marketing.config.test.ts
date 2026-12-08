import { describe, test, expect } from 'vitest';
import {
  MARKETING_CLAIMS,
  USP_FEATURES,
  TRUST_PILLS,
} from '@/lib/config/marketing.config';

describe('marketing.config', () => {
  describe('MARKETING_CLAIMS', () => {
    test('all claims have translation keys starting with landing.marketing', () => {
      Object.values(MARKETING_CLAIMS).forEach((claim) => {
        expect(claim.key).toMatch(/^landing\.marketing\./);
        expect(claim.fallback).toBeTruthy();
        expect(claim.fallback.length).toBeGreaterThan(0);
      });
    });

    test('has required claim entries', () => {
      expect(MARKETING_CLAIMS.heroEyebrow).toBeDefined();
      expect(MARKETING_CLAIMS.headlinePart1).toBeDefined();
      expect(MARKETING_CLAIMS.headlinePart2).toBeDefined();
      expect(MARKETING_CLAIMS.headlineGradient).toBeDefined();
      expect(MARKETING_CLAIMS.subheadline).toBeDefined();
      expect(MARKETING_CLAIMS.trifectaEyebrow).toBeDefined();
      expect(MARKETING_CLAIMS.trifectaHeadline).toBeDefined();
    });
  });

  describe('USP_FEATURES', () => {
    test('has exactly 3 items (text, image, audio)', () => {
      expect(USP_FEATURES).toHaveLength(3);
    });

    test('each feature has icon, titleKey, and descKey under trifecta namespace', () => {
      USP_FEATURES.forEach((feature) => {
        expect(feature.icon).toBeTruthy();
        expect(feature.titleKey).toMatch(/^landing\.marketing\.trifecta\./);
        expect(feature.descKey).toMatch(/^landing\.marketing\.trifecta\./);
      });
    });

    test('icons are text, image, audio', () => {
      const icons = USP_FEATURES.map((f) => f.icon);
      expect(icons).toEqual(['text', 'image', 'audio']);
    });
  });

  describe('TRUST_PILLS', () => {
    test('has 3 pills', () => {
      expect(TRUST_PILLS).toHaveLength(3);
    });

    test('each pill has key + fallback', () => {
      TRUST_PILLS.forEach((pill) => {
        expect(pill.key).toMatch(/^landing\.marketing\.trust\.pills\./);
        expect(pill.fallback).toBeTruthy();
      });
    });
  });
});
