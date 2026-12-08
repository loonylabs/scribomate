'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { CheckCircle, CreditCard, History, Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { BetaGuard } from '@/components/shared/BetaGuard';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { Button } from '@/components/design-system';
import { PurchaseHistory } from '@/components/settings/PurchaseHistory';
import { useAuth } from '@/lib/contexts/AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { formatCreditsFull } from '@/shared/config/credit-packages.config';
import { logger } from '@/lib/logging';

interface Credits {
  total: number;
  remaining: number;
  used: number;
}

/**
 * Billing & Credits Settings Screen
 * Display current tier, credits, and upgrade options
 */
function BillingSettingsContent() {
  const router = useRouter();
  const { t } = useTranslation();
  const { tier, session } = useAuth();
  const [credits, setCredits] = useState<Credits | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchCredits = async () => {
      try {
        if (!session?.access_token) {
          setLoading(false);
          return;
        }

        const data = await apiClient.get<{ quota: { credits: Credits } }>('/api/users/quota');
        if (data.quota?.credits) {
          setCredits(data.quota.credits);
        }
      } catch (error) {
        logger.error('Failed to fetch credits', { context: 'BillingSettingsPage', error: String(error) });
      } finally {
        setLoading(false);
      }
    };

    fetchCredits();
  }, [session?.access_token]);

  return (
    <ScreenLayout>
      {/* Decorative background glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
      </div>

      <div className="max-w-4xl mx-auto px-6 py-12 relative z-10">
        {/* Header */}
        <div className="mb-12">
          <h1 className="text-5xl md:text-6xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent mb-4 tracking-tight">
            {t('settings.billing.credits.title', 'Billing')}
          </h1>
          <div className="h-[2px] w-20 bg-gradient-to-r from-violet-600 to-cyan-500 rounded-full mb-6" />
          <p className="text-lg text-text-secondary font-light">
            {t('settings.billing.credits.manageDesc', 'Manage your subscription and usage credits')}
          </p>
        </div>

        {/* Current Plan */}
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
            {t('settings.billing.credits.currentPlan', 'Plan')}
          </h2>
          <div className="bg-panel rounded-3xl p-8 border border-border/40 shadow-2xl relative overflow-hidden group">
            {/* Subtle corner accent */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/5 blur-3xl rounded-full" />
            
            <div className="flex items-center justify-between relative z-10">
              <div>
                <h3 className="text-3xl font-serif font-bold text-text-primary capitalize mb-2">
                  {tier === 'unregistered'
                    ? t('settings.billing.credits.unregisteredAccount', 'Guest')
                    : t('settings.billing.credits.registeredAccount', 'Pro Member')}
                </h3>
                <p className="text-text-secondary font-light">
                  {tier === 'unregistered'
                    ? t('settings.billing.credits.unregisteredDesc', 'Sign in to sync your progress across devices')
                    : t('settings.billing.credits.registeredDesc', 'Full creative access to all AI modules')}
                </p>
              </div>
              <div className="p-4 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-500">
                <CheckCircle className="w-10 h-10" strokeWidth={1.5} />
              </div>
            </div>
          </div>
        </div>

        {/* Credits Balance */}
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
            {t('settings.billing.credits.creditsBalance', 'Balance')}
          </h2>
          {loading ? (
            <div className="bg-panel p-8 rounded-3xl border border-border/40 flex items-center gap-4">
              <Loader2 className="w-6 h-6 animate-spin text-violet-500" />
              <span className="text-text-secondary font-light">Retrieving balance...</span>
            </div>
          ) : credits ? (
            <div className="bg-panel p-8 rounded-3xl border border-border/40 shadow-2xl">
              <p className="text-[10px] font-bold tracking-widest uppercase text-text-muted mb-4">
                {t('settings.billing.credits.remaining', 'Creative Capacity')}
              </p>
              <p className="text-6xl font-serif font-bold text-violet-500 mb-4">
                {formatCreditsFull(credits.remaining)}
              </p>
              {credits.total > 0 && (
                <>
                  <div className="h-1.5 w-full bg-highlight rounded-full overflow-hidden mb-4">
                    <div
                      className="h-full bg-violet-500 rounded-full"
                      style={{ width: `${Math.min(100, (credits.remaining / credits.total) * 100)}%` }}
                    />
                  </div>
                  <p className="text-sm text-text-muted font-light">
                    {t('settings.billing.credits.used', 'Consumed')}: <span className="text-text-secondary">{formatCreditsFull(credits.used)}</span> / {formatCreditsFull(credits.total)} credits
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="bg-panel p-8 rounded-3xl border border-border/40 text-center">
              <p className="text-text-muted font-light italic">
                {t('settings.billing.credits.loadError', 'Creative balance currently unavailable.')}
              </p>
            </div>
          )}
        </div>

        {/* Orders. Also the fallback when the confirmation email never arrived. */}
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
            {t('settings.billing.orders.title', 'Bestellungen')}
          </h2>
          <PurchaseHistory />
        </div>

        {/* Quick Actions Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Purchase Credits */}
          <div className="bg-panel p-8 rounded-3xl border border-border/40 shadow-xl group hover:border-violet-500/30 transition-all duration-500">
            <div className="mb-6 p-3 rounded-2xl bg-highlight w-fit text-text-secondary group-hover:text-violet-500 transition-colors">
              <CreditCard className="w-6 h-6" strokeWidth={1.5} />
            </div>
            <h3 className="text-xl font-serif font-bold text-text-primary mb-2">
              {t('creditPackages.title', 'Refill Credits')}
            </h3>
            <p className="text-sm text-text-secondary font-light mb-8 leading-relaxed">
              {t('creditPromo.subtitle', 'Acquire additional credits to power your next generations.')}
            </p>
            <Button
              variant="cta"
              size="lg"
              fullWidth
              uppercase
              onClick={() => router.push('/credit-packages')}
              className="rounded-2xl py-4"
            >
              {t('creditPackages.buyNow', 'Buy Credits')}
            </Button>
          </div>

          {/* Usage History */}
          <div className="bg-panel p-8 rounded-3xl border border-border/40 shadow-xl group hover:border-violet-500/30 transition-all duration-500">
            <div className="mb-6 p-3 rounded-2xl bg-highlight w-fit text-text-secondary group-hover:text-violet-500 transition-colors">
              <History className="w-6 h-6" strokeWidth={1.5} />
            </div>
            <h3 className="text-xl font-serif font-bold text-text-primary mb-2">
              {t('settings.billing.credits.usageTitle', 'History')}
            </h3>
            <p className="text-sm text-text-secondary font-light mb-8 leading-relaxed">
              {t('settings.billing.credits.usageDesc', 'Review your detailed creative usage and transactions.')}
            </p>
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              uppercase
              onClick={() => router.push('/settings/usage')}
              className="rounded-2xl py-4"
            >
              {t('settings.billing.credits.viewUsage', 'View History')}
            </Button>
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}

export default function BillingSettingsPage() {
  return (
    <BetaGuard>
      <OfflineGate>
        <BillingSettingsContent />
      </OfflineGate>
    </BetaGuard>
  );
}
