/**
 * TTI Quota Unit Tests
 *
 * Tests for credit calculation functions.
 * New pricing model: real cost from DB + offset credits (storage/egress overhead).
 * - Flash: $0.039/image → 3,900 + 500 = 4,400 credits
 * - Pro:   $0.14/image  → 14,000 + 500 = 14,500 credits
 */

import { describe, test, expect } from 'vitest';
import {
  calculateTTICredits,
  calculateTTICreditsForModel,
  getEstimatedTTICredits,
  getTTICreditsPerImage,
  getTTICostDollars,
  getTTICostDollarsForModel,
  formatTTICredits,
} from '@/lib/tti/ttiQuota';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import type { TTIGenerationResult } from '@/shared/types/tti.types';

// Constants for test assertions
const OFFSET_CREDITS = EXPORT_CONFIG.pricing.image.offsetCredits; // 500
const FLASH_PER_IMAGE = 0.039; // Flash default
const PRO_PER_IMAGE = 0.14;   // Pro model
const CREDITS_PER_USD = 100000;

// Expected credits: ceil(perImage * 100000) + 500
const FLASH_CREDITS = Math.ceil(FLASH_PER_IMAGE * CREDITS_PER_USD) + OFFSET_CREDITS; // 3900 + 500 = 4400
const PRO_CREDITS = Math.ceil(PRO_PER_IMAGE * CREDITS_PER_USD) + OFFSET_CREDITS;     // 14000 + 500 = 14500

describe('TTI Quota', () => {
  describe('calculateTTICreditsForModel', () => {
    test('should calculate Flash model credits (default)', () => {
      expect(calculateTTICreditsForModel()).toBe(FLASH_CREDITS);
      expect(calculateTTICreditsForModel(FLASH_PER_IMAGE)).toBe(FLASH_CREDITS);
    });

    test('should calculate Pro model credits', () => {
      expect(calculateTTICreditsForModel(PRO_PER_IMAGE)).toBe(PRO_CREDITS);
    });

    test('Flash ~ 4,400 credits, Pro ~ 14,500 credits', () => {
      // Note: floating point may cause Math.ceil(0.14 * 100000) = 14001 instead of 14000
      expect(FLASH_CREDITS).toBe(4400);
      expect(PRO_CREDITS).toBeGreaterThanOrEqual(14500);
      expect(PRO_CREDITS).toBeLessThanOrEqual(14501);
    });
  });

  describe('calculateTTICredits', () => {
    test('should calculate credits for a single image (Flash default)', () => {
      const result: TTIGenerationResult = {
        imageBase64: 'base64-data',
        mimeType: 'image/png',
        storagePath: 'user/book/image.png',
        signedUrl: 'https://example.com/signed',
        usage: { imagesGenerated: 1, modelId: 'gemini-flash-image' },
      };

      expect(calculateTTICredits(result)).toBe(FLASH_CREDITS);
    });

    test('should calculate credits for Pro model', () => {
      const result: TTIGenerationResult = {
        imageBase64: 'base64-data',
        mimeType: 'image/png',
        storagePath: 'user/book/image.png',
        signedUrl: 'https://example.com/signed',
        usage: { imagesGenerated: 1, modelId: 'gemini-pro-image' },
      };

      expect(calculateTTICredits(result, PRO_PER_IMAGE)).toBe(PRO_CREDITS);
    });

    test('should scale credits for multiple images', () => {
      const result: TTIGenerationResult = {
        imageBase64: 'base64-data',
        mimeType: 'image/png',
        storagePath: 'user/book/image.png',
        signedUrl: 'https://example.com/signed',
        usage: { imagesGenerated: 4, modelId: 'gemini-flash-image' },
      };

      expect(calculateTTICredits(result)).toBe(FLASH_CREDITS * 4);
    });
  });

  describe('getEstimatedTTICredits', () => {
    test('should return Flash credits for single image by default', () => {
      expect(getEstimatedTTICredits()).toBe(FLASH_CREDITS);
    });

    test('should return Pro credits when specified', () => {
      expect(getEstimatedTTICredits(1, PRO_PER_IMAGE)).toBe(PRO_CREDITS);
    });

    test('should scale for multiple images', () => {
      expect(getEstimatedTTICredits(2)).toBe(FLASH_CREDITS * 2);
      expect(getEstimatedTTICredits(5, PRO_PER_IMAGE)).toBe(PRO_CREDITS * 5);
    });

    test('should handle zero images', () => {
      expect(getEstimatedTTICredits(0)).toBe(0);
    });
  });

  describe('getTTICreditsPerImage', () => {
    test('should return Flash credits per image by default', () => {
      expect(getTTICreditsPerImage()).toBe(FLASH_CREDITS);
    });

    test('should return Pro credits per image', () => {
      expect(getTTICreditsPerImage(PRO_PER_IMAGE)).toBe(PRO_CREDITS);
    });
  });

  describe('getTTICostDollars / getTTICostDollarsForModel', () => {
    test('should convert Flash credits to dollars', () => {
      const costDollars = getTTICostDollars();
      expect(costDollars).toBe(FLASH_CREDITS / CREDITS_PER_USD);
    });

    test('should convert Pro credits to dollars', () => {
      const costDollars = getTTICostDollarsForModel(PRO_PER_IMAGE);
      expect(costDollars).toBe(PRO_CREDITS / CREDITS_PER_USD);
    });
  });

  describe('formatTTICredits', () => {
    test('should format credits with thousand separators', () => {
      expect(formatTTICredits(4400)).toBe('4,400');
      expect(formatTTICredits(14500)).toBe('14,500');
      expect(formatTTICredits(100000)).toBe('100,000');
    });

    test('should add approximate prefix when specified', () => {
      expect(formatTTICredits(4400, true)).toBe('~4,400');
      expect(formatTTICredits(14500, true)).toBe('~14,500');
    });

    test('should not add prefix when approximate is false', () => {
      expect(formatTTICredits(4400, false)).toBe('4,400');
    });

    test('should handle small numbers', () => {
      expect(formatTTICredits(100)).toBe('100');
      expect(formatTTICredits(100, true)).toBe('~100');
    });
  });
});
