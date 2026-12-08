import type { Locale } from '@/lib/i18n/locale';
import { FAQ_SECTIONS, faqItemKeys } from '@/lib/config/faq.config';
import landingDe from '../../../public/locales/de/landing.json';
import landingEn from '../../../public/locales/en/landing.json';

interface Props {
  /** Locale of the page rendering this FaqPage schema. Defaults to 'en'. */
  locale?: Locale;
}

type FaqTexts = Record<string, Record<string, string>>;

const FAQ_TEXTS: Record<Locale, FaqTexts> = {
  de: landingDe.faq as unknown as FaqTexts,
  en: landingEn.faq as unknown as FaqTexts,
};

/** `faq.general.q1` -> the string at faq.general.q1 of the given texts. */
function lookup(texts: FaqTexts, key: string): string {
  const [, group, field] = key.split('.');
  const value = texts[group]?.[field];
  if (typeof value !== 'string') {
    throw new Error(`FaqPageJsonLd: missing translation ${key}`);
  }
  return value;
}

/** Question/answer pairs of the visible FAQ page, in display order. */
export function buildFaqItems(locale: Locale): Array<{ q: string; a: string }> {
  const texts = FAQ_TEXTS[locale];
  return FAQ_SECTIONS.flatMap(({ group, count }) =>
    faqItemKeys(group, count).map(({ question, answer }) => ({
      q: lookup(texts, question),
      a: lookup(texts, answer),
    })),
  );
}

/**
 * Serialises JSON for an inline <script> element. `<` is escaped so that a
 * `</script>` inside any text can never close the element early.
 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/**
 * FAQPage JSON-LD structured data for Google rich snippets.
 *
 * Server-rendered for reliable crawling, and built from the same translation
 * keys the visible page renders (`faq.config.ts`): structured data must say
 * what the page says, so there is no second copy of the answers to drift.
 */
export function FaqPageJsonLd({ locale = 'en' }: Props = {}) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: locale === 'de' ? 'de-DE' : 'en-US',
    mainEntity: buildFaqItems(locale).map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(schema) }}
    />
  );
}
