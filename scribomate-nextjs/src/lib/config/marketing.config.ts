/**
 * Central configuration for marketing claims and landing page content.
 *
 * All claims should be validated before use.
 * IMPORTANT: Any changes to claims require legal/marketing review.
 *
 * Last validated: May 2026
 * Brand frame: "Für Menschen, die Geschichten lieben." ("For people who love stories.")
 */

export const MARKETING_CLAIMS = {
  heroEyebrow: {
    key: 'landing.marketing.heroEyebrow',
    fallback: 'Text · Bild · Stimme — aus einer Hand',
  },
  headlinePart1: {
    key: 'landing.marketing.headlinePart1',
    fallback: 'Aus deiner Idee',
  },
  headlinePart2: {
    key: 'landing.marketing.headlinePart2',
    fallback: 'wird eine',
  },
  headlineGradient: {
    key: 'landing.marketing.headlineGradient',
    fallback: 'Geschichte',
  },
  subheadline: {
    key: 'landing.marketing.subheadline',
    fallback:
      'Personalisierte Geschichten mit Text, Bild und Stimme — in Minuten fertig oder gemeinsam entwickelt — Schritt für Schritt nach deiner Vorstellung.',
  },
  trifectaEyebrow: {
    key: 'landing.marketing.trifecta.eyebrow',
    fallback: 'Alles aus einer Hand',
  },
  trifectaHeadline: {
    key: 'landing.marketing.trifecta.headline',
    fallback: 'Text · Bild · Stimme',
  },
} as const;

export const USP_FEATURES = [
  {
    icon: 'text' as const,
    titleKey: 'landing.marketing.trifecta.text.title',
    descKey: 'landing.marketing.trifecta.text.description',
  },
  {
    icon: 'image' as const,
    titleKey: 'landing.marketing.trifecta.image.title',
    descKey: 'landing.marketing.trifecta.image.description',
  },
  {
    icon: 'audio' as const,
    titleKey: 'landing.marketing.trifecta.audio.title',
    descKey: 'landing.marketing.trifecta.audio.description',
  },
] as const;

export const TRUST_PILLS = [
  { key: 'landing.marketing.trust.pills.euHosting', fallback: '[Eigene Aussage]' },
  { key: 'landing.marketing.trust.pills.noTraining', fallback: '[Eigene Aussage]' },
  { key: 'landing.marketing.trust.pills.gdpr', fallback: '[Eigene Aussage]' },
] as const;
