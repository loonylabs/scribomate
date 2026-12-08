import { describe, it, expect } from 'vitest';
import { buildStyleRefHeader, getStyleRefTotalCount, type StyleRefHeaderOptions } from '@/lib/tti/buildStyleRefHeader';

describe('buildStyleRefHeader', () => {
  describe('legacy overload (number)', () => {
    it('returns empty string for 0', () => {
      expect(buildStyleRefHeader(0)).toBe('');
    });

    it('returns single global style ref header for 1', () => {
      const result = buildStyleRefHeader(1);
      expect(result).toContain('EXACT art style shown in the FIRST reference image');
      expect(result).toContain('defines the target art style only');
      expect(result).toContain('DO copy: line work');
      expect(result).toContain('DO NOT copy: characters');
      expect(result).not.toContain('SECOND');
    });
  });

  describe('options overload (StyleRefHeaderOptions)', () => {
    it('returns empty string when all counts are 0', () => {
      const result = buildStyleRefHeader({ globalStyleRefCount: 0, momentStyleRefCount: 0, momentMoodRefCount: 0 });
      expect(result).toBe('');
    });

    it('returns global-only header when only global ref present', () => {
      const result = buildStyleRefHeader({ globalStyleRefCount: 1, momentStyleRefCount: 0, momentMoodRefCount: 0 });
      expect(result).toContain('EXACT art style shown in the FIRST reference image');
      expect(result).toContain('defines the target art style only');
      expect(result).not.toContain('SECOND');
      expect(result).not.toContain('previously generated scene');
    });

    it('returns moment-only header when only moment style ref present', () => {
      const result = buildStyleRefHeader({ globalStyleRefCount: 0, momentStyleRefCount: 1, momentMoodRefCount: 0 });
      expect(result).toContain('EXACT art style shown in the FIRST reference image');
      expect(result).toContain('style consistency reference');
      expect(result).toContain('extract only its rendering style, lighting mood, and color grading');
      expect(result).not.toContain('previously generated scene');
      expect(result).not.toContain('SECOND');
    });

    it('returns combined header when both global and moment style ref present', () => {
      const result = buildStyleRefHeader({ globalStyleRefCount: 1, momentStyleRefCount: 1, momentMoodRefCount: 0 });
      expect(result).toContain('FIRST and SECOND reference image');
      expect(result).toContain('FIRST reference image defines the target art style palette');
      expect(result).toContain('SECOND reference image is a style consistency reference');
      expect(result).toContain('extract only its rendering style, lighting mood, and color grading');
      expect(result).toContain('BOTH style sources');
      expect(result).toContain('DO NOT copy: characters, objects, scene layout, composition');
      expect(result).not.toContain('previously generated scene');
    });

    it('returns mood-only header when only mood ref present', () => {
      const result = buildStyleRefHeader({ globalStyleRefCount: 0, momentStyleRefCount: 0, momentMoodRefCount: 1 });
      expect(result).toContain('MOOD REFERENCE ONLY');
      expect(result).toContain('color temperature');
      expect(result).toContain('dominant color palette');
      expect(result).toContain('lighting direction');
      expect(result).toContain('DO NOT copy from the FIRST reference image');
      expect(result).toContain('poses');
      expect(result).toContain('composition');
      expect(result).not.toContain('SECOND');
    });

    it('returns combined mood header when global and mood ref present', () => {
      const result = buildStyleRefHeader({ globalStyleRefCount: 1, momentStyleRefCount: 0, momentMoodRefCount: 1 });
      expect(result).toContain('FIRST reference image defines the target art style');
      expect(result).toContain('SECOND reference image is provided for MOOD REFERENCE ONLY');
      expect(result).toContain('DO NOT copy from SECOND');
    });
  });
});

describe('getStyleRefTotalCount', () => {
  it('returns 0 for no refs', () => {
    expect(getStyleRefTotalCount({ globalStyleRefCount: 0, momentStyleRefCount: 0, momentMoodRefCount: 0 })).toBe(0);
  });

  it('returns 1 for global only', () => {
    expect(getStyleRefTotalCount({ globalStyleRefCount: 1, momentStyleRefCount: 0, momentMoodRefCount: 0 })).toBe(1);
  });

  it('returns 1 for moment style only', () => {
    expect(getStyleRefTotalCount({ globalStyleRefCount: 0, momentStyleRefCount: 1, momentMoodRefCount: 0 })).toBe(1);
  });

  it('returns 1 for mood only', () => {
    expect(getStyleRefTotalCount({ globalStyleRefCount: 0, momentStyleRefCount: 0, momentMoodRefCount: 1 })).toBe(1);
  });

  it('returns 2 for global + moment style', () => {
    expect(getStyleRefTotalCount({ globalStyleRefCount: 1, momentStyleRefCount: 1, momentMoodRefCount: 0 })).toBe(2);
  });

  it('returns 2 for global + mood', () => {
    expect(getStyleRefTotalCount({ globalStyleRefCount: 1, momentStyleRefCount: 0, momentMoodRefCount: 1 })).toBe(2);
  });
});
