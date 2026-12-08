import { HeroCTAClient } from './HeroCTAClient';
import { HeroBookStack } from './HeroBookStack';
import { ScrollReveal } from './ScrollReveal';
import { MARKETING_CLAIMS } from '@/lib/config/marketing.config';
import { getServerT } from '@/lib/i18n/server';
import type { Locale } from '@/lib/i18n/locale';

interface HeroSectionProps {
  /** When true, shows "Explore" CTA instead of "Register" (for pending users) */
  isPendingUser?: boolean;
  locale: Locale;
}

/**
 * Hero section for the marketing landing page (Server Component).
 */
export async function HeroSection({ isPendingUser = false, locale }: HeroSectionProps) {
  const t = await getServerT(locale);

  return (
    <section className="px-6 pt-12 pb-12 lg:pt-20 lg:pb-16 overflow-hidden">
      <div className="max-w-7xl mx-auto grid lg:grid-cols-[1.1fr_1fr] gap-12 lg:gap-16 items-center">
        <ScrollReveal direction="up" duration={0.6}>
          <div className="flex flex-col items-center lg:items-start text-center lg:text-left">
            <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-border/40 bg-panel/50 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-accent-mint" />
              {t(MARKETING_CLAIMS.heroEyebrow.key, MARKETING_CLAIMS.heroEyebrow.fallback)}
            </p>

            <h1 className="font-serif font-semibold text-4xl md:text-5xl lg:text-6xl tracking-tight leading-[1.1] text-text-primary mb-6 max-w-3xl">
              {t(MARKETING_CLAIMS.headlinePart1.key, MARKETING_CLAIMS.headlinePart1.fallback)}{' '}
              {t(MARKETING_CLAIMS.headlinePart2.key, MARKETING_CLAIMS.headlinePart2.fallback)}{' '}
              <span className="bg-gradient-to-r from-violet-500 to-orange-400 bg-clip-text text-transparent">
                {t(MARKETING_CLAIMS.headlineGradient.key, MARKETING_CLAIMS.headlineGradient.fallback)}
              </span>
            </h1>

            <p className="text-lg md:text-xl text-text-secondary mb-8 max-w-2xl">
              {t(MARKETING_CLAIMS.subheadline.key, MARKETING_CLAIMS.subheadline.fallback)}
            </p>

            <HeroCTAClient
              isPendingUser={isPendingUser}
              labels={{
                register: t('landing.marketing.cta.register', 'Jetzt registrieren'),
                explore: t('landing.marketing.cta.explore', 'Channels entdecken'),
              }}
            />

            <p className="mt-4 text-sm text-text-muted">
              {isPendingUser
                ? t(
                    'landing.marketing.cta.pendingSubtext',
                    'Your account is on the waitlist. Explore our content while you wait!',
                  )
                : t(
                    'landing.marketing.cta.subtext',
                    'Ohne Abo. Flexible Credits. Sofort loslegen.',
                  )}
            </p>
          </div>
        </ScrollReveal>

        <ScrollReveal direction="up" duration={0.8} delay={0.15}>
          <div className="w-full max-w-[320px] sm:max-w-[400px] lg:max-w-none mx-auto mt-4 lg:mt-0">
            <HeroBookStack locale={locale} />
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}

export default HeroSection;
