'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { User, LogOut, Trash2, AlertTriangle, Info, HardDrive } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';
import { Button } from '@/components/design-system';
import { TosCheckbox } from '@/components/shared';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { useToast } from '@/lib/hooks/useToast';
import { isFeatureEnabled } from '@/lib/config/auth.config';
import { isFeatureEnabled as isAppFeatureEnabled } from '@/lib/config/featureFlags';
import { complianceService } from '@/lib/services/compliance.service';
import { apiClient } from '@/lib/services/api.client';
import { logger } from '@/lib/logging';

/**
 * Account Settings Screen
 * Manage account sign in/out and deletion
 * Includes legal compliance: AGB-Checkbox before registration (§ 305 BGB),
 * improved deletion dialog with data retention info (Art. 17 Abs. 3 DSGVO)
 */
export default function AccountSettingsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, signInWithGoogle, signOut, deleteAccount } = useAuth();
  const { showConfirm } = useConfirmDialog();
  const toast = useToast();

  const [isLoading, setIsLoading] = useState(false);
  const [tosAccepted, setTosAccepted] = useState(false);
  const [tosError, setTosError] = useState(false);
  /** Set while the "you still have paid credit" step is showing. */
  const [pendingRefundCents, setPendingRefundCents] = useState<number | null>(null);
  const [pendingRefundCurrency, setPendingRefundCurrency] = useState('EUR');

  const getDisplayName = () => {
    if (!user) return '';
    return user.user_metadata?.full_name || user.email?.split('@')[0] || 'User';
  };

  // Handle sign out with confirmation
  const confirmSignOut = () => {
    showConfirm({
      title: t('profile.signOutConfirmTitle', 'Sign Out'),
      message: t('profile.signOutConfirmMessage', 'Are you sure you want to sign out?'),
    }, async (confirmed) => {
      if (confirmed) {
        try {
          setIsLoading(true);
          await signOut();
          router.push('/');
        } catch (error) {
          logger.error('Sign out error', { context: 'AccountSettingsPage', error: String(error) });
          toast.error(t('profile.signOutError', 'Failed to sign out'));
        } finally {
          setIsLoading(false);
        }
      }
    });
  };

  /**
   * Deleting while paid credit is still on the account.
   *
   * The terms say leftover paid credit "should be used up or claimed for refund
   * before a voluntary deletion", so the balance has to be raised here rather
   * than silently forfeited. Only asked when there is actually something to
   * lose — a dialog about nothing teaches people to click past dialogs.
   */
  const confirmDeleteAccount = async () => {
    let refundableCents = 0;
    let currency = 'EUR';

    try {
      const status = await apiClient.get<{ refundableCents: number; currency: string }>(
        '/api/account/refund-request'
      );
      refundableCents = status.refundableCents ?? 0;
      currency = status.currency ?? 'EUR';
    } catch (error) {
      // Cannot read the balance — carry on with the plain dialog rather than
      // blocking deletion. The server refuses anyway if a refund is running.
      logger.error('Could not read refundable balance before deletion', {
        context: 'AccountSettingsPage',
        error: String(error),
      });
    }

    if (refundableCents > 0) {
      setPendingRefundCents(refundableCents);
      setPendingRefundCurrency(currency);
      return;
    }

    showConfirm({
      title: t('legal.deleteAccount.title', 'Konto löschen'),
      message: t('profile.deleteAccountConfirmMessage', 'This action cannot be undone. All your data will be permanently deleted.'),
      destructive: true,
    }, async (confirmed) => {
      if (confirmed) await runDeletion();
    });
  };

  const runDeletion = async () => {
    setIsLoading(true);
    try {
      await deleteAccount();
      toast.success(t('profile.accountDeleted', 'Account deleted successfully'));
      router.push('/');
    } catch (error) {
      logger.error('Failed to delete account', { context: 'AccountSettingsPage', error: String(error) });
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t('profile.deleteError', 'Failed to delete account')
      );
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * "Not created" is a normal 2xx outcome, not an error — an open request, or
   * nothing left to refund. Promising a payout in those cases would be a
   * commitment nothing was filed for, so the answer decides the message rather
   * than the mere absence of an exception.
   */
  const requestRefund = async () => {
    setIsLoading(true);
    try {
      const result = await apiClient.post<{ created: boolean; reason?: string }>(
        '/api/account/refund-request',
        { reason: 'account_deletion' }
      );

      if (result.created) {
        toast.success(t('legal.deleteAccount.balanceRequested', 'Erstattung beantragt.'));
      } else if (result.reason === 'already_open') {
        toast.info(
          t(
            'legal.deleteAccount.balanceAlreadyOpen',
            'Für Ihr Konto läuft bereits ein Erstattungsantrag. Wir melden uns innerhalb von 14 Tagen.'
          )
        );
      } else {
        logger.error('Refund request filed nothing', {
          context: 'AccountSettingsPage',
          metadata: { reason: result.reason },
        });
        toast.error(
          t(
            'legal.deleteAccount.balanceRequestFailed',
            'Der Antrag konnte nicht angelegt werden. Bitte wenden Sie sich an info@scribomate.ai — Ihr Guthaben bleibt bestehen.'
          )
        );
      }

      setPendingRefundCents(null);
    } catch (error) {
      logger.error('Failed to request refund', { context: 'AccountSettingsPage', error: String(error) });
      toast.error(t('profile.deleteError', 'Antrag fehlgeschlagen'));
    } finally {
      setIsLoading(false);
    }
  };

  // Handle sign in with ToS validation (§ 305 BGB)
  const onSignIn = async () => {
    if (!tosAccepted) {
      setTosError(true);
      return;
    }
    setTosError(false);

    try {
      setIsLoading(true);
      // Mark ToS as pending acceptance BEFORE OAuth redirect
      await complianceService.markTosPendingAcceptance();
      await signInWithGoogle();
    } catch (error) {
      logger.error('Sign in error', { context: 'AccountSettingsPage', error: String(error) });
      toast.error(t('profile.signInError', 'Failed to sign in'));
    } finally {
      setIsLoading(false);
    }
  };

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
            {t('settings.account.manage.title', 'Account')}
          </h1>
          <div className="h-[2px] w-20 bg-gradient-to-r from-violet-600 to-cyan-500 rounded-full mb-6" />
          <p className="text-lg text-text-secondary font-light">
            {t('settings.account.manage.desc', 'Manage your account and security settings')}
          </p>
        </div>

        {/* Account Status Card */}
        <div className="bg-panel p-8 rounded-3xl border-2 border-border mb-10 shadow-2xl">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6 flex items-center gap-3">
            <User className="w-4 h-4" />
            {t('settings.account.status', 'Status')}
          </h2>
          {user ? (
            <div className="space-y-4">
              <div>
                <p className="text-[10px] font-bold tracking-widest uppercase text-text-muted mb-1">{t('settings.account.email', 'Email')}</p>
                <p className="text-lg text-text-primary font-medium">{user.email}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold tracking-widest uppercase text-text-muted mb-1">{t('settings.account.displayName', 'Display Name')}</p>
                <p className="text-lg text-text-primary font-medium">{getDisplayName()}</p>
              </div>
              <div className="pt-2">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-[10px] font-bold tracking-widest uppercase">
                  {t('settings.account.signedIn', 'Active Session')}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-text-secondary font-light italic">
              {t('settings.account.notSignedIn', 'Not signed in')}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
            {t('profile.accountActions', 'Actions')}
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {user ? (
              <>
                <button
                  onClick={confirmSignOut}
                  disabled={isLoading}
                  className="flex items-center justify-center gap-3 px-8 py-4 rounded-2xl bg-highlight border border-border text-text-primary font-bold text-xs tracking-widest uppercase hover:bg-danger/10 hover:text-danger hover:border-danger/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed group"
                >
                  <LogOut className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  {isLoading ? t('profile.signingOut', 'Signing out...') : t('profile.signOut', 'Sign Out')}
                </button>

                {isFeatureEnabled('deleteAccount') && (
                  <button
                    onClick={confirmDeleteAccount}
                    disabled={isLoading}
                    className="flex items-center justify-center gap-3 px-8 py-4 rounded-2xl bg-highlight border border-border text-text-muted font-bold text-xs tracking-widest uppercase hover:bg-danger/10 hover:text-danger hover:border-danger/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-4 h-4" />
                    {isLoading ? t('profile.deleting', 'Deleting...') : t('profile.deleteAccount', 'Delete Account')}
                  </button>
                )}
              </>
            ) : isAppFeatureEnabled('googleLogin') && (
              <div className="col-span-full space-y-8">
                {/* ToS Checkbox */}
                <div className="p-6 bg-highlight border border-border/40 rounded-3xl">
                  <TosCheckbox
                    checked={tosAccepted}
                    onChange={(checked) => {
                      setTosAccepted(checked);
                      if (checked) setTosError(false);
                    }}
                    error={tosError}
                  />
                </div>

                {/* Google Login Button */}
                <Button
                  variant="cta"
                  size="xl"
                  fullWidth
                  uppercase
                  onClick={onSignIn}
                  disabled={isLoading}
                  className="rounded-3xl"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  {isLoading ? t('profile.signingIn', 'Signing in...') : t('legal.consentCheckbox.continueToGoogle', 'Continue with Google')}
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Info Boxes */}
        {user && isFeatureEnabled('deleteAccount') && (
          <div className="space-y-6">
            <div className="p-6 rounded-3xl bg-amber-500/5 border border-amber-500/20 flex items-start gap-4">
              <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" strokeWidth={1.5} />
              <p className="text-amber-500/80 text-sm font-light leading-relaxed">
                {t('settings.account.deleteWarning', 'Account deletion is permanent. All your creative works and data will be removed from our systems forever.')}
              </p>
            </div>

            <div className="p-8 rounded-3xl bg-highlight border border-border/40">
              <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-primary mb-6 flex items-center gap-3">
                <Info className="w-4 h-4 text-text-muted" strokeWidth={1.5} />
                {t('legal.deleteAccount.retainedTitle', 'Legal Retention')}
              </h3>
              <ul className="space-y-3">
                {[
                  t('legal.deleteAccount.retainedList.email', 'Email address logs'),
                  t('legal.deleteAccount.retainedList.ip', 'Security audit trails'),
                  t('legal.deleteAccount.retainedList.purchases', 'Financial transaction records'),
                  t('legal.deleteAccount.retainedList.consent', 'Privacy consent history'),
                  t('legal.deleteAccount.retainedList.withdrawal', 'Withdrawal declarations'),
                  t('legal.deleteAccount.retainedList.refund', 'Refund records'),
                ].map((item, i) => (
                  <li key={i} className="flex items-center gap-3 text-sm text-text-secondary font-light">
                    <div className="w-1 h-1 rounded-full bg-border" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-text-muted mt-8 leading-relaxed">
                {t('legal.deleteAccount.retainedNote', 'Placeholder – insert your own legal text here.')}
              </p>
            </div>

            <div className="p-6 rounded-3xl bg-highlight border border-border/40 flex items-start gap-4">
              <HardDrive className="w-5 h-5 text-text-muted flex-shrink-0 mt-0.5" strokeWidth={1.5} />
              <p className="text-sm text-text-secondary font-light leading-relaxed">
                {t('legal.deleteAccount.gdriveNote', 'Your media files in the Google Drive folder "Scribomate" will be preserved and can be deleted by you at any time.')}
              </p>
            </div>
          </div>
        )}

        {/*
          Raised only when there is actually paid credit to lose. The terms ask
          for it to be used up or claimed before a voluntary deletion, and a
          dialog that appears when nothing is at stake teaches people to click
          past dialogs.
        */}
        {pendingRefundCents !== null && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="refund-before-delete-title"
          >
            <div className="w-full max-w-lg bg-panel border border-border rounded-2xl shadow-xl p-6">
              <h2
                id="refund-before-delete-title"
                className="text-xl font-semibold text-text-primary mb-3"
              >
                {t('legal.deleteAccount.balanceTitle', 'Sie haben noch bezahltes Guthaben')}
              </h2>
              <p className="text-text-secondary mb-4 leading-relaxed">
                {t('legal.deleteAccount.balanceIntro', 'Auf Ihrem Konto ist ein bezahltes Restguthaben von {{amount}}. Sie haben drei Möglichkeiten:', {
                  amount: new Intl.NumberFormat('de-DE', {
                    style: 'currency',
                    currency: pendingRefundCurrency,
                  }).format(pendingRefundCents / 100),
                })}
              </p>
              <ul className="space-y-2 text-sm text-text-secondary mb-6">
                {[
                  t('legal.deleteAccount.balanceUse', 'Guthaben zuerst aufbrauchen.'),
                  t('legal.deleteAccount.balanceRefund', 'Erstattung beantragen.'),
                  t('legal.deleteAccount.balanceWaive', 'Trotzdem löschen — Verzicht auf die Erstattung.'),
                ].map((item, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-text-muted">·</span>
                    {item}
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-3">
                <Button
                  variant="cta"
                  size="md"
                  onClick={requestRefund}
                  disabled={isLoading}
                  isLoading={isLoading}
                >
                  {t('legal.deleteAccount.balanceRefundCta', 'Erstattung beantragen')}
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setPendingRefundCents(null)}
                  disabled={isLoading}
                >
                  {t('common.cancel', 'Abbrechen')}
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingRefundCents(null);
                    void runDeletion();
                  }}
                  disabled={isLoading}
                  className="text-sm text-text-muted hover:text-danger underline underline-offset-4"
                >
                  {t('legal.deleteAccount.balanceWaiveCta', 'Ohne Erstattung löschen')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ScreenLayout>
  );
}
