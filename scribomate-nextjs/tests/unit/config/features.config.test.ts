/**
 * Features Configuration Tests
 *
 * Tests feature flags and utility functions.
 */

import { describe, it, expect } from 'vitest';
import {
  FEATURES,
  isFeatureEnabled,
  isFeatureAvailableForTier,
  getEnabledFeatures,
  getBetaFeatures,
} from '@/lib/config/features.config';

describe('features.config', () => {
  describe('FEATURES', () => {
    it('has WHITEBOARD feature enabled', () => {
      expect(FEATURES.WHITEBOARD).toBeDefined();
      expect(FEATURES.WHITEBOARD.enabled).toBe(true);
      expect(FEATURES.WHITEBOARD.id).toBe('whiteboard');
    });

    it('has WHITEBOARD_STORY_PREVIEW feature disabled (beta)', () => {
      expect(FEATURES.WHITEBOARD_STORY_PREVIEW).toBeDefined();
      expect(FEATURES.WHITEBOARD_STORY_PREVIEW.enabled).toBe(false);
      expect(FEATURES.WHITEBOARD_STORY_PREVIEW.beta).toBe(true);
      expect(FEATURES.WHITEBOARD_STORY_PREVIEW.id).toBe('whiteboard-story-preview');
      expect(FEATURES.WHITEBOARD_STORY_PREVIEW.description).toContain('story preview');
    });

    it('has core features defined', () => {
      expect(FEATURES.BOOK_CREATION).toBeDefined();
      expect(FEATURES.SECTION_CREATOR).toBeDefined();
    });

    it('has TTS features defined', () => {
      expect(FEATURES.TTS_ENABLED).toBeDefined();
      expect(FEATURES.TTS_MULTIPLE_VOICES).toBeDefined();
    });
  });

  describe('isFeatureEnabled', () => {
    it('returns true for enabled features', () => {
      expect(isFeatureEnabled('whiteboard')).toBe(true);
      expect(isFeatureEnabled('book-creation')).toBe(true);
    });

    it('returns false for disabled features', () => {
      expect(isFeatureEnabled('whiteboard-story-preview')).toBe(false);
      expect(isFeatureEnabled('collaborative')).toBe(false);
    });

    it('returns false for unknown features', () => {
      expect(isFeatureEnabled('unknown-feature')).toBe(false);
    });
  });

  describe('isFeatureAvailableForTier', () => {
    it('returns true for features without tier requirement', () => {
      expect(isFeatureAvailableForTier('whiteboard', 'free')).toBe(true);
      expect(isFeatureAvailableForTier('book-creation', 'free')).toBe(true);
    });

    it('returns false for disabled features regardless of tier', () => {
      expect(isFeatureAvailableForTier('whiteboard-story-preview', 'enterprise')).toBe(false);
    });

    it('respects tier hierarchy for pro features', () => {
      expect(isFeatureAvailableForTier('export-pdf', 'free')).toBe(false);
      expect(isFeatureAvailableForTier('export-pdf', 'basic')).toBe(false);
      expect(isFeatureAvailableForTier('export-pdf', 'pro')).toBe(true);
      expect(isFeatureAvailableForTier('export-pdf', 'enterprise')).toBe(true);
    });
  });

  describe('getEnabledFeatures', () => {
    it('returns only enabled features', () => {
      const enabled = getEnabledFeatures();
      expect(enabled.every((f) => f.enabled)).toBe(true);
    });

    it('does not include disabled features', () => {
      const enabled = getEnabledFeatures();
      const disabledIds = ['whiteboard-story-preview', 'collaborative', 'ai-illustrations'];
      expect(enabled.every((f) => !disabledIds.includes(f.id))).toBe(true);
    });
  });

  describe('getBetaFeatures', () => {
    it('returns only beta features', () => {
      const beta = getBetaFeatures();
      expect(beta.every((f) => f.beta)).toBe(true);
    });

    it('includes WHITEBOARD_STORY_PREVIEW as beta', () => {
      const beta = getBetaFeatures();
      expect(beta.some((f) => f.id === 'whiteboard-story-preview')).toBe(true);
    });
  });
});
