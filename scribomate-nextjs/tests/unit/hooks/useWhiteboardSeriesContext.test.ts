// @vitest-environment jsdom
/**
 * Tests for useWhiteboardSeriesContext hook and getExtractionConfig helper
 */

import { describe, test, expect } from 'vitest';
import { getExtractionConfig } from '@/lib/hooks/useWhiteboardSeriesContext';

describe('getExtractionConfig', () => {
  test('should skip series entities when series-bound', () => {
    const config = getExtractionConfig(true);
    // Series-level entities are skipped
    expect(config.extractGenre).toBe(false);
    expect(config.extractWorldLore).toBe(false); // World-level, already defined
    expect(config.extractAudience).toBe(false);
    expect(config.extractNarrative).toBe(false);
    expect(config.extractStyle).toBe(false);
    // Episode-specific entities are extracted
    expect(config.extractSetting).toBe(true); // Now episode-specific (WorldLore feature)
    expect(config.extractPlot).toBe(true);
    expect(config.extractSections).toBe(true);
    expect(config.extractCharacters).toBe(true);
  });

  test('should extract all when not series-bound', () => {
    const config = getExtractionConfig(false);
    expect(config.extractGenre).toBe(true);
    expect(config.extractWorldLore).toBe(true);
    expect(config.extractSetting).toBe(true);
    expect(config.extractAudience).toBe(true);
    expect(config.extractNarrative).toBe(true);
    expect(config.extractStyle).toBe(true);
    expect(config.extractPlot).toBe(true);
    expect(config.extractSections).toBe(true);
    expect(config.extractCharacters).toBe(true);
  });

  test('should return all boolean fields', () => {
    const config = getExtractionConfig(true);
    const keys = Object.keys(config);
    // Now includes extractWorldLore (9 fields total)
    expect(keys).toHaveLength(9);
    keys.forEach((key) => {
      expect(typeof config[key as keyof typeof config]).toBe('boolean');
    });
  });
});
