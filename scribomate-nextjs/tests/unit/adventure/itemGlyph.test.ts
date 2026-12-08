import { describe, it, expect } from 'vitest';
import { itemGlyphForPurpose } from '@/lib/adventure/itemGlyph';

describe('itemGlyphForPurpose', () => {
  it('mappt critical → key', () => {
    expect(itemGlyphForPurpose('critical')).toBe('key');
  });

  it('mappt reward → trophy', () => {
    expect(itemGlyphForPurpose('reward')).toBe('trophy');
  });

  it('mappt optional → gem', () => {
    expect(itemGlyphForPurpose('optional')).toBe('gem');
  });
});
