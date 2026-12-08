/**
 * Tests for locale-aware content utilities.
 *
 * @since Story cms04: Public Channel Pages
 */

import { describe, test, expect } from 'vitest';
import { getSectionContent } from '@/lib/cms/content.utils';

describe('getSectionContent', () => {
  const baseSectionDE = {
    name: 'Kapitel 1',
    rewrite: { content: 'Rewritten German content' },
    drafts: [{ content: 'Draft German content' }],
    translations: {
      en: { name: 'Chapter 1', content: 'English translation content' },
    },
  };

  const baseSectionEN = {
    name: 'Chapter 1',
    rewrite: { content: 'Rewritten English content' },
    drafts: [{ content: 'Draft English content' }],
    translations: {
      de: { name: 'Kapitel 1', content: 'German translation content' },
    },
  };

  test('returns native content when locale matches book language', () => {
    const result = getSectionContent(baseSectionDE, 'de', 'de');

    expect(result.name).toBe('Kapitel 1');
    expect(result.content).toBe('Rewritten German content');
    expect(result.isTranslation).toBe(false);
  });

  test('prefers rewrite over draft for native content', () => {
    const result = getSectionContent(baseSectionDE, 'de', 'de');
    expect(result.content).toBe('Rewritten German content');
  });

  test('falls back to draft when no rewrite exists', () => {
    const section = {
      name: 'Kapitel 1',
      rewrite: null,
      drafts: [{ content: 'Draft content only' }],
    };

    const result = getSectionContent(section, 'de', 'de');
    expect(result.content).toBe('Draft content only');
    expect(result.isTranslation).toBe(false);
  });

  test('returns empty string when no native content exists', () => {
    const section = {
      name: 'Empty Section',
      rewrite: null,
      drafts: null,
    };

    const result = getSectionContent(section, 'de', 'de');
    expect(result.content).toBe('');
    expect(result.isTranslation).toBe(false);
  });

  test('returns translation when locale differs and translation exists', () => {
    const result = getSectionContent(baseSectionDE, 'en', 'de');

    expect(result.name).toBe('Chapter 1');
    expect(result.content).toBe('English translation content');
    expect(result.isTranslation).toBe(true);
  });

  test('uses translated name when available', () => {
    const result = getSectionContent(baseSectionEN, 'de', 'en');
    expect(result.name).toBe('Kapitel 1');
  });

  test('falls back to native name when translation has no name', () => {
    const section = {
      name: 'Chapter 1',
      rewrite: { content: 'English content' },
      translations: {
        de: { content: 'German translation' },
      },
    };

    const result = getSectionContent(section, 'de', 'en');
    expect(result.name).toBe('Chapter 1');
    expect(result.content).toBe('German translation');
    expect(result.isTranslation).toBe(true);
  });

  test('falls back to native content when translation missing', () => {
    const section = {
      name: 'Kapitel 1',
      rewrite: { content: 'German content' },
      translations: null,
    };

    const result = getSectionContent(section, 'en', 'de');
    expect(result.name).toBe('Kapitel 1');
    expect(result.content).toBe('German content');
    expect(result.isTranslation).toBe(false);
  });

  test('falls back to native when translation has empty content', () => {
    const section = {
      name: 'Kapitel 1',
      rewrite: { content: 'German content' },
      translations: {
        en: { name: 'Chapter 1', content: '' },
      },
    };

    const result = getSectionContent(section, 'en', 'de');
    expect(result.name).toBe('Kapitel 1');
    expect(result.content).toBe('German content');
    expect(result.isTranslation).toBe(false);
  });

  test('sets isTranslation flag correctly for different scenarios', () => {
    // Native: false
    expect(getSectionContent(baseSectionDE, 'de', 'de').isTranslation).toBe(false);
    // Translation: true
    expect(getSectionContent(baseSectionDE, 'en', 'de').isTranslation).toBe(true);
    // Fallback (no translation): false
    const noTranslation = { name: 'Test', rewrite: { content: 'test' } };
    expect(getSectionContent(noTranslation, 'en', 'de').isTranslation).toBe(false);
  });
});
