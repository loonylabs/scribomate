import { describe, it, expect } from 'vitest';
import enMira from '../../../public/locales/en/mira-cards.json';
import deMira from '../../../public/locales/de/mira-cards.json';

/**
 * The pack-opening "collect" button (PackOpeningOverlay) was a hardcoded German
 * literal "Einsammeln ›". It must come from a locale key so the English pack
 * page shows "Collect ›".
 */
describe('mira-cards pack collect label', () => {
  it('English pack.collect is localized (not German)', () => {
    expect(enMira.miraCards.pack.collect).toBe('Collect ›');
  });

  it('German pack.collect stays "Einsammeln ›"', () => {
    expect(deMira.miraCards.pack.collect).toBe('Einsammeln ›');
  });
});
