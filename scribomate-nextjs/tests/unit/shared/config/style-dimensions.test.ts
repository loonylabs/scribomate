/**
 * Tests for style-dimensions.config.ts
 *
 * Verifies the fallback hierarchy for style dimensions:
 * Beat (scene-specific) > Narrative/Style (global) > BookType defaults > Generic defaults
 */

import { describe, it, expect } from 'vitest';
import {
  getStyleDefaults,
  getGlobalDimension,
  getSceneDimension,
  BOOK_TYPE_STYLE_DEFAULTS,
  GENERIC_STYLE_DEFAULTS,
} from '@/shared/config/style-dimensions.config';
import { BookType } from '@/shared/config/book-types.config';

describe('style-dimensions.config', () => {
  describe('getStyleDefaults', () => {
    it('returns BookType-specific defaults for valid BookType', () => {
      const defaults = getStyleDefaults(BookType.ChildrensBook);
      expect(defaults.global.defaultPacing).toBe('brisk and engaging, short scenes');
      expect(defaults.scene.scenePacing).toBe('quick, keep momentum');
    });

    it('returns Novel defaults for adult fiction', () => {
      const defaults = getStyleDefaults(BookType.Novel);
      expect(defaults.global.defaultSceneApproach).toBe('fully immersive, literary scenic writing');
    });

    it('returns generic defaults for undefined BookType', () => {
      const defaults = getStyleDefaults(undefined);
      expect(defaults).toBe(GENERIC_STYLE_DEFAULTS);
    });

    it('returns generic defaults for invalid BookType', () => {
      const defaults = getStyleDefaults('invalid_type');
      expect(defaults).toBe(GENERIC_STYLE_DEFAULTS);
    });
  });

  describe('getGlobalDimension', () => {
    it('returns provided value if present', () => {
      const result = getGlobalDimension('defaultPacing', 'custom pacing', BookType.Novel);
      expect(result).toBe('custom pacing');
    });

    it('returns BookType default if no value provided', () => {
      const result = getGlobalDimension('defaultPacing', undefined, BookType.ChildrensBook);
      expect(result).toBe('brisk and engaging, short scenes');
    });

    it('returns generic default if no BookType', () => {
      const result = getGlobalDimension('defaultPacing', undefined, undefined);
      expect(result).toBe(GENERIC_STYLE_DEFAULTS.global.defaultPacing);
    });
  });

  describe('getSceneDimension', () => {
    it('returns beat value if present (highest priority)', () => {
      const result = getSceneDimension(
        'scenePacing',
        'rapid and breathless',
        'default pacing',
        BookType.Novel
      );
      expect(result).toBe('rapid and breathless');
    });

    it('returns global default if no beat value', () => {
      const result = getSceneDimension(
        'scenePacing',
        undefined,
        'measured and deliberate',
        BookType.Novel
      );
      expect(result).toBe('measured and deliberate');
    });

    it('returns BookType scene default if no beat or global value', () => {
      const result = getSceneDimension(
        'scenePacing',
        undefined,
        undefined,
        BookType.ChildrensBook
      );
      expect(result).toBe('quick, keep momentum');
    });

    it('returns generic scene default if nothing else available', () => {
      const result = getSceneDimension(
        'scenePacing',
        undefined,
        undefined,
        undefined
      );
      expect(result).toBe(GENERIC_STYLE_DEFAULTS.scene.scenePacing);
    });
  });

  describe('BookType-specific defaults', () => {
    it('has all three BookTypes configured', () => {
      expect(BOOK_TYPE_STYLE_DEFAULTS[BookType.ChildrensBook]).toBeDefined();
      expect(BOOK_TYPE_STYLE_DEFAULTS[BookType.YoungAdult]).toBeDefined();
      expect(BOOK_TYPE_STYLE_DEFAULTS[BookType.Novel]).toBeDefined();
    });

    it('each BookType has all global dimensions', () => {
      Object.values(BookType).forEach(bookType => {
        const defaults = BOOK_TYPE_STYLE_DEFAULTS[bookType];
        expect(defaults.global.defaultSceneApproach).toBeDefined();
        expect(defaults.global.defaultPacing).toBeDefined();
        expect(defaults.global.defaultDetailLevel).toBeDefined();
        expect(defaults.global.defaultEmotionalRange).toBeDefined();
        expect(defaults.global.proseConstraints).toBeDefined();
        expect(defaults.global.toneGuardrails).toBeDefined();
      });
    });

    it('each BookType has all scene dimensions', () => {
      Object.values(BookType).forEach(bookType => {
        const defaults = BOOK_TYPE_STYLE_DEFAULTS[bookType];
        expect(defaults.scene.scenePacing).toBeDefined();
        expect(defaults.scene.sceneDetailLevel).toBeDefined();
        expect(defaults.scene.sceneEmotionalTone).toBeDefined();
        expect(defaults.scene.sceneApproach).toBeDefined();
        expect(defaults.scene.sceneFocus).toBeDefined();
      });
    });
  });
});
