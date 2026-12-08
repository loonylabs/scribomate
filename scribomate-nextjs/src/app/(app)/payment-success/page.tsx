'use client';

/**
 * PaymentSuccessScreen
 *
 * Shown after successful Lemon Squeezy payment redirect.
 * Refreshes quota and displays new credit balance.
 */
import React, { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { CheckCircle, ArrowRight, Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { Button } from '@/components/design-system';
import { useQuota } from '@/lib/contexts/QuotaContext';

export default function PaymentSuccessPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const { credits, refresh, isLoading } = useQuota();
  const hasInitialized = useRef(false);
  const lastKnownCredits = useRef(credits?.remainingCredits ?? null);

  // Keep track of last known credit value (don't show "..." if we had a value before)
  if (credits?.remainingCredits != null) {
    lastKnownCredits.current = credits.remainingCredits;
  }

  // Single controlled refresh loop on mount
  // Webhook processing may take 1-5 seconds, so we retry a few times
  useEffect(() => {
    if (hasInitialized.current) return;
    hasInitialized.current = true;

    let isCancelled = false;
    const retryDelays = [1000, 3000, 5000]; // Retry at 1s, 3s, 5s

    const runRefreshLoop = async () => {
      for (const delay of retryDelays) {
        if (isCancelled) break;
        await new Promise(resolve => setTimeout(resolve, delay));
        if (isCancelled) break;
        await refresh();
      }
    };

    runRefreshLoop();

    return () => {
      isCancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Intentionally empty - run only once on mount

  // Display value: prefer current credits, fall back to last known
  const displayCredits = credits?.remainingCredits ?? lastKnownCredits.current;

  const handleBackToApp = () => {
    router.push('/');
  };

  // The Book Creator is an admin-only surface, so a paying customer must not be
  // pushed into it. The dashboard is neutral: it shows the new balance and the
  // user's books, and leaves the next step to them.
  const handleGoToDashboard = () => {
    router.push('/dashboard');
  };

  return (
    <ScreenLayout>
      <div className="min-h-[80vh] flex items-center justify-center p-4">
        <div className="bg-panel rounded-2xl shadow-xl p-8 max-w-md w-full text-center">
          {/* Success Icon */}
          <div className="w-20 h-20 bg-green-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle className="w-10 h-10 text-green-500" />
          </div>

          <h1 className="text-2xl font-bold text-text-primary mb-2">
            {t('payment.success.title', 'Payment Successful!')}
          </h1>

          <p className="text-text-secondary mb-6">
            {t('payment.success.message', 'Your credits have been added to your account.')}
          </p>

          {/* Credit Balance */}
          <div className="bg-violet-500/10 rounded-xl p-4 mb-6">
            <p className="text-sm text-violet-500 mb-1">
              {t('payment.success.newBalance', 'Your new credit balance')}
            </p>
            <p className="text-3xl font-bold text-violet-500">
              {displayCredits != null ? (
                `${(displayCredits / 1000000).toFixed(2)}M`
              ) : isLoading ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </span>
              ) : (
                '...'
              )}
            </p>
          </div>

          {/* Receipt Note */}
          <p className="text-sm text-text-muted mb-6">
            {t('payment.success.receiptNote', 'A receipt has been sent to your email.')}
          </p>

          {/* Action Buttons */}
          <div className="space-y-3">
            <Button
              variant="gradientPurple"
              size="lg"
              fullWidth
              onClick={handleGoToDashboard}
            >
              {t('payment.success.startCreating', 'Start Creating')}
              <ArrowRight className="w-4 h-4" />
            </Button>

            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={handleBackToApp}
            >
              {t('payment.success.backToApp', 'Back to Home')}
            </Button>
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}
