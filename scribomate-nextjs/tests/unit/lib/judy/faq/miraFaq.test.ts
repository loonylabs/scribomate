/**
 * Mira FAQ data-model integrity + pure-helper tests.
 *
 * The integrity block is the key regression guard: it asserts that every FAQ
 * item is coherent (has an answer or a beacon), that every beacon target is a
 * declared data-tour value, and that every i18n key actually exists in BOTH the
 * de and en mira-cards locale files — so a typo or a forgotten translation
 * fails CI instead of producing a dead button at runtime.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  MIRA_FAQ,
  MIRA_DATA_TOUR_TARGET_VALUES,
  MIRA_FAQ_SEEN_KEY_PREFIX,
  getMiraFaq,
  getMiraFaqScope,
  miraFaqSeenKey,
  miraBeaconSelector,
  deriveShowHelpDot,
  type MiraFaqScope,
  type MiraFaqItem,
} from '@/lib/judy/faq/miraFaq';

const SCOPES: MiraFaqScope[] = ['mira-hub', 'mira-tonight', 'mira-builder'];
const ALL_ITEMS: MiraFaqItem[] = SCOPES.flatMap((s) => MIRA_FAQ[s]);
const VALID_INTENSITIES = ['soft', 'strong', 'spotlight'];

function loadLocale(locale: 'de' | 'en'): Record<string, unknown> {
  const raw = readFileSync(
    resolve(process.cwd(), `public/locales/${locale}/mira-cards.json`),
    'utf8',
  );
  return JSON.parse(raw) as Record<string, unknown>;
}

/** Resolve a dotted i18n key against a nested object; null when absent. */
function lookup(obj: Record<string, unknown>, dottedKey: string): unknown {
  return dottedKey
    .split('.')
    .reduce<unknown>((acc, k) => (acc == null ? undefined : (acc as Record<string, unknown>)[k]), obj);
}

const de = loadLocale('de');
const en = loadLocale('en');

describe('MIRA_FAQ data-model integrity', () => {
  it('uses globally unique item ids', () => {
    const ids = ALL_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every item has at least an answer or a beacon', () => {
    for (const item of ALL_ITEMS) {
      expect(
        Boolean(item.answerKey) || Boolean(item.beaconTarget),
        `item "${item.id}" has neither answerKey nor beaconTarget`,
      ).toBe(true);
    }
  });

  it('every beaconTarget is a declared data-tour value', () => {
    for (const item of ALL_ITEMS) {
      if (item.beaconTarget) {
        expect(
          MIRA_DATA_TOUR_TARGET_VALUES,
          `item "${item.id}" points at undeclared target "${item.beaconTarget}"`,
        ).toContain(item.beaconTarget);
      }
    }
  });

  it('every beaconIntensity (when set) is valid', () => {
    for (const item of ALL_ITEMS) {
      if (item.beaconIntensity) {
        expect(VALID_INTENSITIES).toContain(item.beaconIntensity);
      }
    }
  });

  it('every questionKey and answerKey exists in BOTH de and en locales', () => {
    for (const item of ALL_ITEMS) {
      for (const key of [item.questionKey, item.answerKey].filter(Boolean) as string[]) {
        expect(lookup(de, key), `missing de key: ${key}`).toBeTruthy();
        expect(lookup(en, key), `missing en key: ${key}`).toBeTruthy();
      }
    }
  });
});

describe('getMiraFaqScope', () => {
  it('maps the exact hub path only', () => {
    expect(getMiraFaqScope('/mira-cards')).toBe('mira-hub');
  });

  it('maps the tonight and builder sub-routes', () => {
    expect(getMiraFaqScope('/mira-cards/tonight')).toBe('mira-tonight');
    expect(getMiraFaqScope('/mira-cards/builder')).toBe('mira-builder');
    expect(getMiraFaqScope('/mira-cards/tonight/whatever')).toBe('mira-tonight');
  });

  it('returns undefined for Mira pages without FAQ', () => {
    expect(getMiraFaqScope('/mira-cards/deck')).toBeUndefined();
    expect(getMiraFaqScope('/mira-cards/pack')).toBeUndefined();
    expect(getMiraFaqScope('/mira-cards/sandbox')).toBeUndefined();
  });

  it('returns undefined for non-Mira routes', () => {
    expect(getMiraFaqScope('/whiteboard')).toBeUndefined();
    expect(getMiraFaqScope('/book-creator')).toBeUndefined();
  });
});

describe('deriveShowHelpDot', () => {
  const items = getMiraFaq('mira-hub');
  const key = miraFaqSeenKey('mira-hub');

  it('is false when scope is undefined', () => {
    expect(deriveShowHelpDot(undefined, items, new Set())).toBe(false);
  });

  it('is false when there are no items', () => {
    expect(deriveShowHelpDot('mira-hub', [], new Set())).toBe(false);
  });

  it('is false while the cache has not loaded (null)', () => {
    expect(deriveShowHelpDot('mira-hub', items, null)).toBe(false);
  });

  it('is true when the scope has not been seen', () => {
    expect(deriveShowHelpDot('mira-hub', items, new Set())).toBe(true);
  });

  it('is false once the scope is recorded as seen', () => {
    expect(deriveShowHelpDot('mira-hub', items, new Set([key]))).toBe(false);
  });
});

describe('key + selector helpers', () => {
  it('builds the seen key with the prefix', () => {
    expect(miraFaqSeenKey('mira-tonight')).toBe(`${MIRA_FAQ_SEEN_KEY_PREFIX}mira-tonight`);
  });

  it('builds the data-tour selector', () => {
    expect(miraBeaconSelector('mira-roll-all')).toBe('[data-tour="mira-roll-all"]');
  });
});
