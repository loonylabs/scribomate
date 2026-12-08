// @vitest-environment jsdom
/**
 * Tests for EPUB Template Selector Logic
 *
 * Tests that the template selector correctly identifies
 * which templates should be disabled based on image availability.
 *
 * @since KDP EPUB Publishing Feature v2.0 (Story 2)
 */

import { describe, test, expect } from 'vitest';
import { TEMPLATE_REGISTRY, TEMPLATE_KEYS } from '@/components/shared/ExportStudio/EpubEditor/templates';
import type { EpubPageTemplate } from '@/shared/types/tti.layout.types';

// Simulates the disabled logic from EpubTemplateSelector
function getDisabledTemplates(hasImage: boolean): EpubPageTemplate[] {
  return TEMPLATE_KEYS.filter((key) => {
    const entry = TEMPLATE_REGISTRY[key];
    return entry.requiresImage && !hasImage;
  });
}

function getEnabledTemplates(hasImage: boolean): EpubPageTemplate[] {
  return TEMPLATE_KEYS.filter((key) => {
    const entry = TEMPLATE_REGISTRY[key];
    return !(entry.requiresImage && !hasImage);
  });
}

describe('Template Selector Logic', () => {
  test('when page has no image, image-requiring templates are disabled', () => {
    const disabled = getDisabledTemplates(false);
    expect(disabled).toContain('image-top');
    expect(disabled).toContain('image-left');
    expect(disabled).toContain('fullscreen-overlay');
    expect(disabled).not.toContain('text-only');
  });

  test('when page has an image, all templates are enabled', () => {
    const disabled = getDisabledTemplates(true);
    expect(disabled).toHaveLength(0);
  });

  test('text-only is always enabled regardless of image', () => {
    expect(getEnabledTemplates(false)).toContain('text-only');
    expect(getEnabledTemplates(true)).toContain('text-only');
  });

  test('only text-only is enabled when no image is available', () => {
    const enabled = getEnabledTemplates(false);
    expect(enabled).toEqual(['text-only']);
  });

  test('all 5 templates are enabled when image is available', () => {
    const enabled = getEnabledTemplates(true);
    expect(enabled).toHaveLength(5);
  });
});
