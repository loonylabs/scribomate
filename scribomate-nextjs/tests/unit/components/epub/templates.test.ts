// @vitest-environment jsdom
/**
 * Tests for EPUB Template Registry
 *
 * Validates that the template registry is correctly configured
 * and all templates have consistent metadata.
 *
 * @since KDP EPUB Publishing Feature v2.0 (Story 2)
 */

import { describe, test, expect } from 'vitest';
import {
  TEMPLATE_REGISTRY,
  TEMPLATE_KEYS,
} from '@/components/shared/ExportStudio/EpubEditor/templates';
import type { EpubPageTemplate } from '@/shared/types/tti.layout.types';

describe('TEMPLATE_REGISTRY', () => {
  test('contains exactly 5 templates', () => {
    expect(TEMPLATE_KEYS).toHaveLength(5);
  });

  test('has entries for all EpubPageTemplate values', () => {
    const expected: EpubPageTemplate[] = [
      'image-top',
      'image-bottom',
      'image-left',
      'fullscreen-overlay',
      'text-only',
    ];
    for (const key of expected) {
      expect(TEMPLATE_REGISTRY[key]).toBeDefined();
    }
  });

  test('each template has a component, label, icon, and requiresImage', () => {
    for (const key of TEMPLATE_KEYS) {
      const entry = TEMPLATE_REGISTRY[key];
      expect(typeof entry.component).toBe('function');
      expect(typeof entry.label).toBe('string');
      expect(entry.label.length).toBeGreaterThan(0);
      expect(typeof entry.icon).toBe('string');
      expect(entry.icon.length).toBeGreaterThan(0);
      expect(typeof entry.requiresImage).toBe('boolean');
    }
  });

  test('text-only template does not require an image', () => {
    expect(TEMPLATE_REGISTRY['text-only'].requiresImage).toBe(false);
  });

  test('image templates require an image', () => {
    expect(TEMPLATE_REGISTRY['image-top'].requiresImage).toBe(true);
    expect(TEMPLATE_REGISTRY['image-left'].requiresImage).toBe(true);
    expect(TEMPLATE_REGISTRY['fullscreen-overlay'].requiresImage).toBe(true);
  });

  test('TEMPLATE_KEYS matches Object.keys of TEMPLATE_REGISTRY', () => {
    expect(TEMPLATE_KEYS).toEqual(Object.keys(TEMPLATE_REGISTRY));
  });
});
