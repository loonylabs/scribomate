import { Sparkle } from 'lucide-react';
import { BandCTAClient } from './BandCTAClient';
import { getServerT } from '@/lib/i18n/server';
import type { Locale } from '@/lib/i18n/locale';
import { WhiteboardMockClient } from './WhiteboardMockClient';
import { ScrollReveal } from './ScrollReveal';

/**
 * Whiteboard use-case band — conversational story development.
 */
export async function WhiteboardBand({ locale }: { locale: Locale }) {
  const t = await getServerT(locale);

  return (
    <section className="px-6 py-20 lg:py-28 overflow-hidden">
      <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
        <ScrollReveal direction="left" duration={0.6}>
          <div>
            <span className="inline-flex items-center gap-2 mb-5 rounded-full bg-violet-500/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.15em] text-violet-700 dark:text-violet-300">
              <Sparkle className="w-3.5 h-3.5" />
              {t('landing.marketing.bands.whiteboard.eyebrow', 'Whiteboard')}
            </span>
            <h2 className="font-serif font-semibold text-3xl md:text-4xl lg:text-[44px] leading-tight tracking-tight text-text-primary mb-5">
              {t('landing.marketing.bands.whiteboard.headline1', 'Deine eigene Geschichte —')}
              <br />
              {t('landing.marketing.bands.whiteboard.headline2', 'im Dialog entwickelt')}
            </h2>
            <p className="text-lg text-text-secondary leading-relaxed max-w-xl mb-7">
              {t(
                'landing.marketing.bands.whiteboard.subline',
                "Ein Funke einer Idee reicht. Die KI fragt nach, schlägt vor, inspiriert — und entwickelt gemeinsam mit dir Plot, Charaktere und Setting. Du bist nicht allein. Mit einem Klick wird daraus deine Story.",
              )}
            </p>
            <BandCTAClient
              targetUrl="/whiteboard"
              label={t('landing.marketing.bands.whiteboard.cta', 'Idee entwickeln')}
            />
          </div>
        </ScrollReveal>

        <ScrollReveal direction="right" duration={0.6} delay={0.15}>
          <WhiteboardMockClient
            userInitials={t('landing.marketing.bands.whiteboard.mock.userInitials', 'D')}
            msg1User={t(
              'landing.marketing.bands.whiteboard.mock.msg1User',
              'Ich hab so eine vage Idee — eine Detektivin im Berlin der 1920er, vielleicht mit was Übernatürlichem? Oder was meinst du?',
            )}
            msg2AiIntro={t(
              'landing.marketing.bands.whiteboard.mock.msg2AiIntro',
              'Spannende Richtung! Hier zwei Möglichkeiten, wie das Übernatürliche reinspielen könnte:',
            )}
            msg2AiOption1Bold={t('landing.marketing.bands.whiteboard.mock.msg2AiOption1Bold', 'Sie sieht Geister')}
            msg2AiOption1={t('landing.marketing.bands.whiteboard.mock.msg2AiOption1', 'Berlin nach dem Krieg ist voll davon, niemand glaubt ihr.')}
            msg2AiOption2Bold={t('landing.marketing.bands.whiteboard.mock.msg2AiOption2Bold', 'Sie liest Erinnerungen')}
            msg2AiOption2={t('landing.marketing.bands.whiteboard.mock.msg2AiOption2', 'durch Berührung sieht sie die letzten Momente eines Toten.')}
            msg2AiOutro={t('landing.marketing.bands.whiteboard.mock.msg2AiOutro', 'Welche Richtung zieht dich mehr an?')}
            msg3User={t(
              'landing.marketing.bands.whiteboard.mock.msg3User',
              'Die mit den Geistern! Aber sie muss es unbedingt verbergen — sonst landet sie in der Anstalt.',
            )}
            statusReady={t('landing.marketing.bands.whiteboard.mock.statusReady', 'Bereit für deine Story')}
            statusButton={t('landing.marketing.bands.whiteboard.mock.statusButton', 'Story erstellen')}
          />
        </ScrollReveal>
      </div>
    </section>
  );
}
