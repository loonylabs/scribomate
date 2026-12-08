import { ScreenLayout } from '@/components/layout';
import { HeroSection } from './HeroSection';
import { WaitlistBanner } from './WaitlistBanner';
import { USPTrifecta } from './USPTrifecta';
import { MiraCardsBand } from './MiraCardsBand';
import { WhiteboardBand } from './WhiteboardBand';
import { TrustSection } from './TrustSection';
import { FinalCTASection } from './FinalCTASection';
import { ScrollIndicator } from './ScrollIndicator';
import { FeaturedChannelLazy } from './FeaturedChannelLazy';
import type { Locale } from '@/lib/i18n/locale';

interface LandingPageUnauthProps {
  /** Show waitlist status banner for pending users */
  showWaitlistBanner?: boolean;
  /**
   * URL-derived locale (from `[locale]`-segment). Sub-Server-Components
   * MUST receive this and pass it to `getServerT(locale)` — using the
   * default cookie-based fallback would render DE on `/en/` pages until
   * the cookie syncs (multi-second flash visible to crawlers + first-time
   * visitors).
   */
  locale: Locale;
}

/**
 * Marketing landing page for unregistered and pending users (Server Component).
 */
export async function LandingPageUnauth({
  showWaitlistBanner = false,
  locale,
}: LandingPageUnauthProps) {
  return (
    <ScreenLayout>
      {showWaitlistBanner && <WaitlistBanner />}

      <div className="relative min-h-screen">
        <HeroSection isPendingUser={showWaitlistBanner} locale={locale} />
        <USPTrifecta locale={locale} />
        <MiraCardsBand locale={locale} />
        <FeaturedChannelLazy locale={locale} />
        <WhiteboardBand locale={locale} />
        <TrustSection locale={locale} />
        <FinalCTASection isPendingUser={showWaitlistBanner} locale={locale} />
      </div>

      <ScrollIndicator />
    </ScreenLayout>
  );
}

export default LandingPageUnauth;
