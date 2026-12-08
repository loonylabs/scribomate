import { PenTool, Image, Headphones } from 'lucide-react';
import { MARKETING_CLAIMS, USP_FEATURES } from '@/lib/config/marketing.config';
import { getServerT } from '@/lib/i18n/server';
import type { Locale } from '@/lib/i18n/locale';
import { ScrollReveal } from './ScrollReveal';

const ICONS = {
  text: PenTool,
  image: Image,
  audio: Headphones,
} as const;

const ICON_TINTS = {
  text: 'bg-violet-500/10 text-violet-500',
  image: 'bg-orange-400/15 text-orange-400',
  audio: 'bg-mint-400/20 text-mint-500',
} as const;

/**
 * USP Trifecta: Three feature icons (Text, Image, Audio) with descriptions.
 * Communicates the "all-from-one-source" value proposition at a glance.
 */
export async function USPTrifecta({ locale }: { locale: Locale }) {
  const t = await getServerT(locale);

  return (
    <section className="px-6 py-20 bg-surface border-y border-border/40 overflow-hidden">
      <div className="max-w-5xl mx-auto">
        <ScrollReveal direction="up" duration={0.6}>
          <p className="text-center text-xs font-bold uppercase tracking-[0.18em] text-text-muted mb-3">
            {t(MARKETING_CLAIMS.trifectaEyebrow.key, MARKETING_CLAIMS.trifectaEyebrow.fallback)}
          </p>
          <h2 className="text-center font-serif font-semibold text-2xl md:text-3xl text-text-primary tracking-tight mb-12">
            {t(MARKETING_CLAIMS.trifectaHeadline.key, MARKETING_CLAIMS.trifectaHeadline.fallback)}
          </h2>
        </ScrollReveal>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-10">
          {USP_FEATURES.map((feature, index) => {
            const Icon = ICONS[feature.icon];
            const tint = ICON_TINTS[feature.icon];
            return (
              <ScrollReveal key={feature.icon} direction="up" duration={0.5} delay={index * 0.1}>
                <div className="flex flex-col items-center text-center">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-5 ${tint} transition-transform duration-300 hover:scale-110`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="font-serif text-xl font-semibold text-text-primary mb-2">
                    {t(feature.titleKey)}
                  </h3>
                  <p className="text-sm text-text-secondary leading-relaxed max-w-[280px]">
                    {t(feature.descKey)}
                  </p>
                </div>
              </ScrollReveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

