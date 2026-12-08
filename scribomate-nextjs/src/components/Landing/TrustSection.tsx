import Link from 'next/link';
import { FileText } from 'lucide-react';
import { TRUST_PILLS } from '@/lib/config/marketing.config';
import { getServerT } from '@/lib/i18n/server';
import { localizedHref, type Locale } from '@/lib/i18n/locale';
import { ScrollReveal } from './ScrollReveal';

/**
 * Trust section: heading, subtitle and three slim pills (template texts).
 */
export async function TrustSection({ locale }: { locale: Locale }) {
  const t = await getServerT(locale);

  return (
    <section className="px-6 py-20 bg-surface border-y border-border/40 text-center overflow-hidden">
      <div className="max-w-3xl mx-auto">
        <ScrollReveal direction="up" duration={0.6}>
          <h2 className="text-2xl md:text-3xl font-serif font-semibold text-text-primary mb-3">
            {t(
              'landing.marketing.trust.title',
              'Platzhalter – hier eigene Aussagen zu Datenschutz und Sicherheit einsetzen.',
            )}
          </h2>
          <p className="text-text-secondary mb-10 max-w-xl mx-auto">
            {t(
              'landing.marketing.trust.subtitle',
              'Platzhalter – hier eigene Rechtstexte einsetzen.',
            )}
          </p>
        </ScrollReveal>

        <div className="flex flex-wrap justify-center gap-3 mb-8">
          {TRUST_PILLS.map((pill, index) => (
            <ScrollReveal key={pill.key} direction="up" duration={0.5} delay={index * 0.1}>
              <span
                className="inline-flex items-center gap-2 rounded-full border border-border bg-panel px-5 py-2 text-sm font-medium text-text-secondary transition-all duration-300 hover:border-violet-500/30"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-accent-mint" />
                {t(pill.key, pill.fallback)}
              </span>
            </ScrollReveal>
          ))}
        </div>

        <ScrollReveal direction="up" duration={0.5} delay={0.3}>
          <Link
            href={localizedHref('/legal/privacy', locale)}
            className="inline-flex items-center gap-2 text-sm text-accent-violet hover:text-accent-violet/80 transition-colors"
          >
            <FileText className="w-4 h-4" />
            {t('landing.marketing.trust.privacyLink', 'Datenschutzerklärung lesen')}
          </Link>
        </ScrollReveal>
      </div>
    </section>
  );
}

