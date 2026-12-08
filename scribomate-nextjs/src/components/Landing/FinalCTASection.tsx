import { FinalCTAClient } from './FinalCTAClient';
import { getServerT } from '@/lib/i18n/server';
import type { Locale } from '@/lib/i18n/locale';
import { ScrollReveal } from './ScrollReveal';

interface Props {
  isPendingUser?: boolean;
  locale: Locale;
}

/**
 * Bottom-of-page conversion push.
 */
export async function FinalCTASection({ isPendingUser = false, locale }: Props) {
  const t = await getServerT(locale);

  return (
    <section className="px-6 py-24 lg:py-28 text-center bg-gradient-to-br from-violet-500/5 via-transparent to-orange-400/5 overflow-hidden">
      <div className="max-w-3xl mx-auto">
        <ScrollReveal direction="up" duration={0.6}>
          <h2 className="font-serif font-semibold text-3xl md:text-4xl lg:text-5xl leading-tight tracking-tight text-text-primary mb-5">
            {t(
              'landing.marketing.finalCta.title',
              'Bereit für deine erste Geschichte?',
            )}
          </h2>
          <p className="text-lg text-text-secondary mb-8">
            {t(
              'landing.marketing.cta.subtext',
              'Ohne Abo. Flexible Credits. Sofort loslegen.',
            )}
          </p>
          <div className="flex justify-center">
            <FinalCTAClient
              isPendingUser={isPendingUser}
              labels={{
                register: t('landing.marketing.cta.register', 'Jetzt registrieren'),
                explore: t('landing.marketing.cta.explore', 'Channels entdecken'),
              }}
            />
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}

