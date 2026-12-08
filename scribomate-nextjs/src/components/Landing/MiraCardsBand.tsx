import { BandCTAClient } from './BandCTAClient';
import { getServerT } from '@/lib/i18n/server';
import type { Locale } from '@/lib/i18n/locale';
import { HandVisualClient } from './HandVisualClient';
import { ScrollReveal } from './ScrollReveal';

export async function MiraCardsBand({ locale }: { locale: Locale }) {
  const t = await getServerT(locale);
  const labels = [
    t('landing.marketing.bands.miraCards.hand.labels.held', 'Held'),
    t('landing.marketing.bands.miraCards.hand.labels.ort', 'Ort'),
    t('landing.marketing.bands.miraCards.hand.labels.konflikt', 'Konflikt'),
  ];

  const handLabels = {
    fromOf: t('landing.marketing.bands.miraCards.hand.fromOf', 'Aus 14 Karten wählst du 3'),
    tagline: t('landing.marketing.bands.miraCards.hand.tagline', '„Du bestimmst die Geschichte."'),
    chosen: t('landing.marketing.bands.miraCards.hand.chosen', 'Gewählt · 3 von 14'),
    handEyebrow: t('landing.marketing.bands.miraCards.hand.handEyebrow', 'Deine Hand · 11 weitere'),
  };

  return (
    <section className="px-6 py-20 lg:py-28 overflow-hidden">
      <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
        <ScrollReveal direction="left" duration={0.6}>
          <BandLeft t={t} />
        </ScrollReveal>
        <ScrollReveal direction="right" duration={0.6} delay={0.15}>
          <HandVisualClient labels={labels} handLabels={handLabels} />
        </ScrollReveal>
      </div>
    </section>
  );
}

function BandLeft({ t }: { t: (key: string, fallback?: string) => string }) {
  return (
    <div>
      <span className="inline-flex items-center gap-2 mb-5 rounded-full bg-violet-500/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.15em] text-violet-700 dark:text-violet-300">
        <MiniWaxDot />
        {t('landing.marketing.bands.miraCards.eyebrow', 'Mira Cards')}
      </span>
      <h2 className="font-serif font-semibold text-3xl md:text-4xl lg:text-[44px] leading-tight tracking-tight text-text-primary mb-5">
        {t('landing.marketing.bands.miraCards.headline1', 'Sammle täglich Karten —')}
        <br />
        <span className="italic font-medium text-violet-700 dark:text-violet-300">
          {t('landing.marketing.bands.miraCards.headline2', 'und mach Geschichten daraus.')}
        </span>
      </h2>
      <p className="text-lg text-text-secondary leading-relaxed max-w-xl mb-7">
        {t(
          'landing.marketing.bands.miraCards.subline',
          'Jeden Morgen wartet ein neues Päckchen. Helden, Orte und Konflikte landen in deinem Atelier — und du entscheidest, wann und mit welchen Karten ihr heute Abend eine Gutenachtgeschichte erzählt.',
        )}
      </p>
      <div className="flex items-center gap-5 flex-wrap">
        <BandCTAClient
          targetUrl="/mira-cards"
          label={t('landing.marketing.bands.miraCards.cta', 'Päckchen kostenlos abholen')}
        />
        <span className="inline-flex flex-col gap-0.5 font-serif italic text-sm text-text-muted leading-snug">
          <span>{t('landing.marketing.bands.miraCards.freeLine1', 'Immer kostenlos.')}</span>
          <span>
            {t('landing.marketing.bands.miraCards.freeLine2', 'Nicht erwerbbar — kein In-App-Kauf.')}
          </span>
        </span>
      </div>
    </div>
  );
}

function MiniWaxDot() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[9px] font-serif italic font-semibold text-amber-50 leading-none"
      style={{
        background:
          'radial-gradient(circle at 32% 30%, #c75a36 0%, #9a3a20 55%, #6e2510 100%)',
        boxShadow:
          'inset 0 -1px 1px rgba(40,10,5,.4), inset 0 1px 1px rgba(255,200,170,.4), 0 1px 2px rgba(60,20,10,.3)',
        marginTop: -1,
        letterSpacing: '-0.05em',
      }}
    >
      M
    </span>
  );
}
