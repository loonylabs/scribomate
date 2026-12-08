// @vitest-environment jsdom
/**
 * The FAQPage JSON-LD must say exactly what the visible FAQ page says.
 *
 * It used to carry its own hard-coded English answers, which drifted from the
 * page (and from the terms) without any test noticing. It is now built from the
 * same translation keys FaqClient renders; these tests pin that.
 */

import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import React from 'react';
import { FaqPageJsonLd, buildFaqItems, serializeJsonLd } from '@/components/seo/FaqPageJsonLd';
import { FAQ_SECTIONS, faqItemKeys } from '@/lib/config/faq.config';
import landingDe from '../../../public/locales/de/landing.json';
import landingEn from '../../../public/locales/en/landing.json';

type FaqTexts = Record<string, Record<string, string>>;
const TEXTS = {
  de: landingDe.faq as unknown as FaqTexts,
  en: landingEn.faq as unknown as FaqTexts,
} as const;

function renderSchema(locale?: 'de' | 'en') {
  const { container } = render(locale ? <FaqPageJsonLd locale={locale} /> : <FaqPageJsonLd />);
  const script = container.querySelector('script[type="application/ld+json"]');
  expect(script).not.toBeNull();
  return JSON.parse(script!.innerHTML);
}

describe('FaqPageJsonLd', () => {
  it.each(['de', 'en'] as const)('emits a valid FAQPage schema (%s)', (locale) => {
    const schema = renderSchema(locale);
    expect(schema['@context']).toBe('https://schema.org');
    expect(schema['@type']).toBe('FAQPage');
    expect(schema.inLanguage).toBe(locale === 'de' ? 'de-DE' : 'en-US');
    for (const entity of schema.mainEntity) {
      expect(entity['@type']).toBe('Question');
      expect(entity.acceptedAnswer['@type']).toBe('Answer');
      expect(typeof entity.name).toBe('string');
      expect(entity.acceptedAnswer.text.length).toBeGreaterThan(0);
    }
  });

  it.each(['de', 'en'] as const)('answers with the visible page texts, in page order (%s)', (locale) => {
    const expected = FAQ_SECTIONS.flatMap(({ group, count }) =>
      faqItemKeys(group, count).map((_, i) => ({
        name: TEXTS[locale][group][`q${i + 1}`],
        text: TEXTS[locale][group][`a${i + 1}`],
      })),
    );

    const schema = renderSchema(locale);
    const actual = schema.mainEntity.map((e: { name: string; acceptedAnswer: { text: string } }) => ({
      name: e.name,
      text: e.acceptedAnswer.text,
    }));

    expect(actual).toEqual(expected);
  });

  it('covers every question of each FAQ category in the translation files', () => {
    // A question added to landing.json but not to FAQ_SECTIONS would be missing
    // from both the page and the schema; catch it here rather than in review.
    for (const locale of ['de', 'en'] as const) {
      for (const { group, count } of FAQ_SECTIONS) {
        const questions = Object.keys(TEXTS[locale][group]).filter((k) => /^q\d+$/.test(k));
        expect(questions.length, `${locale} faq.${group}`).toBe(count);
      }
    }
  });

  it('defaults to English', () => {
    const schema = renderSchema();
    expect(schema.inLanguage).toBe('en-US');
    expect(schema.mainEntity[0].name).toBe(TEXTS.en.general.q1);
    expect(buildFaqItems('en')[0].q).toBe(TEXTS.en.general.q1);
  });

  it('cannot close its script element early', () => {
    const out = serializeJsonLd({ text: '</script><script>alert(1)</script>' });
    expect(out).not.toContain('</script>');
    expect(JSON.parse(out).text).toBe('</script><script>alert(1)</script>');
  });
});
