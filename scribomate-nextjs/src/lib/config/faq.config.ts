/**
 * The questions the public FAQ page shows, in display order.
 *
 * Shared by the visible page (`FaqClient`) and the FAQPage JSON-LD
 * (`FaqPageJsonLd`), so search engines are handed exactly the text a visitor
 * reads. The texts themselves live in `faq.<group>.q<n>` / `faq.<group>.a<n>`
 * of public/locales/<lang>/landing.json — nowhere else.
 */

export const FAQ_SECTIONS = [
  { group: 'general', count: 6 },
  { group: 'bookCreation', count: 3 },
  { group: 'payment', count: 6 },
  { group: 'dataPrivacy', count: 6 },
  { group: 'technical', count: 2 },
] as const;

export type FaqGroup = (typeof FAQ_SECTIONS)[number]['group'];

export interface FaqItemKeys {
  question: string;
  answer: string;
}

/** Translation keys of one category's questions, e.g. `faq.general.q1` / `faq.general.a1`. */
export function faqItemKeys(group: FaqGroup, count: number): FaqItemKeys[] {
  return Array.from({ length: count }, (_, i) => ({
    question: `faq.${group}.q${i + 1}`,
    answer: `faq.${group}.a${i + 1}`,
  }));
}
