/**
 * Tests for EPUB Zod schemas — image customization fields
 *
 * @since EPUB Image Customization v1.0
 */

import { describe, test, expect } from 'vitest';
import {
  epubPageSchema,
  epubPageConfigSchema,
  focalPointSchema,
} from '@/lib/api/schemas/epub.schemas';

// ─── focalPointSchema ─────────────────────────────────────

describe('focalPointSchema', () => {
  test('accepts valid focal point at center', () => {
    expect(focalPointSchema.safeParse({ x: 50, y: 50 }).success).toBe(true);
  });

  test('accepts valid focal point at edges', () => {
    expect(focalPointSchema.safeParse({ x: 0, y: 0 }).success).toBe(true);
    expect(focalPointSchema.safeParse({ x: 100, y: 100 }).success).toBe(true);
  });

  test('rejects x below 0', () => {
    expect(focalPointSchema.safeParse({ x: -1, y: 50 }).success).toBe(false);
  });

  test('rejects y above 100', () => {
    expect(focalPointSchema.safeParse({ x: 50, y: 101 }).success).toBe(false);
  });
});

// ─── epubPageSchema — image customization fields ──────────

describe('epubPageSchema — image customization', () => {
  const basePage = {
    id: 's1-p0',
    pageNumber: 1,
    template: 'image-top' as const,
    text: 'Hello world.',
    sectionId: 's1',
  };

  test('accepts page without image customization fields', () => {
    expect(epubPageSchema.safeParse(basePage).success).toBe(true);
  });

  test('accepts page with imageSplitPercent', () => {
    expect(epubPageSchema.safeParse({ ...basePage, imageSplitPercent: 40 }).success).toBe(true);
  });

  test('rejects imageSplitPercent below 30', () => {
    expect(epubPageSchema.safeParse({ ...basePage, imageSplitPercent: 20 }).success).toBe(false);
  });

  test('rejects imageSplitPercent above 70', () => {
    expect(epubPageSchema.safeParse({ ...basePage, imageSplitPercent: 80 }).success).toBe(false);
  });

  test('accepts page with focalPoint', () => {
    expect(epubPageSchema.safeParse({ ...basePage, focalPoint: { x: 30, y: 70 } }).success).toBe(true);
  });

  test('rejects invalid focalPoint', () => {
    expect(epubPageSchema.safeParse({ ...basePage, focalPoint: { x: -5, y: 50 } }).success).toBe(false);
  });

  test('accepts page with imageZoom', () => {
    expect(epubPageSchema.safeParse({ ...basePage, imageZoom: 150 }).success).toBe(true);
  });

  test('rejects imageZoom below 100', () => {
    expect(epubPageSchema.safeParse({ ...basePage, imageZoom: 50 }).success).toBe(false);
  });

  test('rejects imageZoom above 300', () => {
    expect(epubPageSchema.safeParse({ ...basePage, imageZoom: 350 }).success).toBe(false);
  });

  test('accepts page with all customization fields', () => {
    const result = epubPageSchema.safeParse({
      ...basePage,
      imageSplitPercent: 55,
      focalPoint: { x: 25, y: 75 },
      imageZoom: 120,
    });
    expect(result.success).toBe(true);
  });
});

// ─── epubPageConfigSchema — image customization fields ────

describe('epubPageConfigSchema — image customization', () => {
  const baseConfig = { template: 'image-top' as const };

  test('accepts config without image customization fields', () => {
    expect(epubPageConfigSchema.safeParse(baseConfig).success).toBe(true);
  });

  test('accepts config with all customization fields', () => {
    const result = epubPageConfigSchema.safeParse({
      ...baseConfig,
      imageSplitPercent: 50,
      focalPoint: { x: 50, y: 50 },
      imageZoom: 100,
    });
    expect(result.success).toBe(true);
  });

  test('rejects config with out-of-range imageSplitPercent', () => {
    expect(epubPageConfigSchema.safeParse({ ...baseConfig, imageSplitPercent: 90 }).success).toBe(false);
  });
});
