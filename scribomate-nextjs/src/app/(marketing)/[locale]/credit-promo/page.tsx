'use client';

/**
 * UnregisteredCreditPromoScreen - Next.js Migration (locale-aware)
 *
 * Promotional page for unregistered users showing credit packages
 * without prices (encouraging signup first).
 */
import React, { use } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { SubPageHeader } from '@/components/shared';
import { Button } from '@/components/design-system';
import { PricingPackageGrid } from '@/components/shared/Pricing/PricingPackageGrid';
import { TRUST_PILLS } from '@/lib/config/marketing.config';
import { useAuth } from '@/lib/contexts/AuthContext';

interface Props {
  params: Promise<{ locale: string }>;
}

export default function CreditPromoPage({ params }: Props) {
  // Param is currently consumed only for locale-validation by the parent layout.
  // If we later need it client-side (e.g. localized analytics), it's already wired.
  use(params);
  const { t } = useTranslation();
  const router = useRouter();
  const { user, isLoading, openLoginDialog } = useAuth();

  React.useEffect(() => {
    if (!isLoading && user) {
      router.replace('/credit-packages');
    }
  }, [user, isLoading, router]);

  // Anonymous buy → open the familiar Google-OAuth login dialog, then return
  // to /credit-packages so the user can click Buy again and trigger the
  // BGB withdrawal modal (which must run from an authenticated context).
  const handleRegisterToBuy = () => openLoginDialog('/credit-packages');

  return (
    <ScreenLayout>
      {/* Decorative background glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
        <div className="absolute bottom-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-500/5 blur-[120px] rounded-full animate-pulse" style={{ animationDelay: '2s' }} />
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 relative z-10">
        {/* Page Title */}
        <SubPageHeader
          title={t('creditPromo.hero', 'Credits für deine nächste Geschichte')}
          subtitle={t('creditPromo.subtitle', 'Wähle dein Paket — keine Abos, kein monatliches Reset, keine Verfallsdaten.')}
          dividerGradient="from-violet-600 to-emerald-500"
        />

        {/* Packages Grid — same price display as logged-in users */}
        <PricingPackageGrid
          renderAction={() => (
            <Button
              variant="cta"
              size="md"
              fullWidth
              uppercase
              onClick={handleRegisterToBuy}
              className="rounded-2xl"
            >
              {t('creditPromo.registerToBuy', 'Registrieren & kaufen')}
            </Button>
          )}
        />
        <div className="max-w-3xl mx-auto mt-6 space-y-1 text-center">
          <p className="text-[10px] text-text-muted">
            {t('creditPackages.vatDisclaimerShort', '* Prices in EUR. Payment and tax handling via Lemon Squeezy. Final price at checkout.')}
          </p>
          <p className="text-[10px] text-text-muted">
            {t('creditPromo.audioDisclaimer', '** Approximate audiobook length. Actual duration depends on book length, voice, and pacing.')}
          </p>
        </div>

        {/* Trust Pills — small confidence anchor right after pricing */}
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          {TRUST_PILLS.map((pill) => (
            <span
              key={pill.key}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-panel px-5 py-2 text-sm font-medium text-text-secondary"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-accent-mint" />
              {t(pill.key, pill.fallback)}
            </span>
          ))}
        </div>

        {/* Features Section — solid surface card so the page grid doesn't bleed through */}
        <div className="mt-12 py-12 bg-surface border border-border/40 rounded-2xl shadow-sm">
          <div className="max-w-5xl mx-auto text-center">
            <h2 className="text-xs font-bold tracking-[0.3em] uppercase text-text-muted mb-8">
              {t('creditPromo.whyTitle', 'Why Choose Scribomate?')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6 px-6">
              {[1, 2, 3, 4].map((num) => (
                <div key={num} className="space-y-3">
                  <div className="text-2xl text-violet-500 font-light italic font-serif">0{num}.</div>
                  <h3 className="text-lg font-serif font-bold text-text-primary">
                    {t(`creditPromo.feature${num}Title`)}
                  </h3>
                  <p className="text-sm text-text-secondary font-light leading-relaxed">
                    {t(`creditPromo.feature${num}Desc`)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* CTA Section — solid surface + violet/orange gradient overlay */}
        <div className="relative mt-12 mb-12 rounded-3xl bg-surface border border-border/40 shadow-sm overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-violet-500/10 via-transparent to-orange-400/10 pointer-events-none" />
          <div className="relative text-center px-6 py-16">
            <h2 className="font-serif font-semibold text-3xl md:text-4xl tracking-tight text-text-primary mb-4">
              {t('creditPromo.ctaTitle', 'Bereit für deine erste Geschichte?')}
            </h2>
            <p className="text-lg text-text-secondary mb-8 max-w-xl mx-auto">
              {t('creditPromo.ctaSubtitle', 'Ohne Abo. Flexible Credits. Sofort loslegen.')}
            </p>
            <Button
              variant="nav"
              size="lg"
              onClick={handleRegisterToBuy}
              className="rounded-full px-7 py-3"
            >
              {t('creditPromo.createAccount', 'Jetzt kostenlos registrieren')}
            </Button>
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}
