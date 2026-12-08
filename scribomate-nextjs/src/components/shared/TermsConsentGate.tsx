'use client';

/**
 * Asking for consent to changed terms.
 *
 * Two steps: say that the terms changed and link to them; if the user declines,
 * tell them the contract will end and on what date. Checked at app start and after
 * login only, never mid-session. Until the deadline the dialogue can be set aside
 * for the session; afterwards that way out closes.
 *
 * The explanatory paragraphs are placeholders in the public repository — the
 * original restated the operator's lawyer's wording. Insert your own.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ExternalLink, Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/contexts/AuthContext';
import { complianceService, type TosStatus } from '@/lib/services/compliance.service';
import { Button } from '@/components/design-system';
import { logger } from '@/lib/logging';

type Step = 'consent' | 'consequence';

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'long' }).format(new Date(iso));
}

export function TermsConsentGate() {
  const { user, isLoading, signOut } = useAuth();
  const router = useRouter();

  const [status, setStatus] = useState<TosStatus | null>(null);
  const [step, setStep] = useState<Step>('consent');
  const [isSubmitting, setIsSubmitting] = useState(false);

  /**
   * Set aside for this session only.
   *
   * Deliberately not persisted: the gate is checked at app start, so the
   * question comes back on the next visit. Until the deadline the user is
   * entitled to keep working — that is what the termination bought them over a
   * suspension — and a modal without a way out would take exactly that away.
   */
  const [dismissed, setDismissed] = useState(false);

  // Deliberately keyed on the user id alone: re-running this on every render
  // would poll the endpoint, and re-running it mid-session is exactly what the
  // component must not do.
  useEffect(() => {
    if (isLoading || !user) {
      setStatus(null);
      return;
    }

    let cancelled = false;
    complianceService
      .getTosStatus()
      .then((result) => {
        if (!cancelled) setStatus(result);
      })
      .catch((error) => {
        logger.error('Could not check terms status', {
          context: 'TermsConsentGate',
          error: String(error),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, isLoading]);

  const accept = useCallback(async () => {
    setIsSubmitting(true);
    try {
      const result = await complianceService.recordTosAcceptance();
      if (!result.success) throw new Error(result.message ?? 'unknown');
      // Consent also withdraws a running termination, server-side.
      setStatus((prev) => (prev ? { ...prev, hasAccepted: true } : prev));
    } catch (error) {
      logger.error('Failed to record terms acceptance', {
        context: 'TermsConsentGate',
        error: String(error),
      });
      setIsSubmitting(false);
    }
  }, []);

  if (!user || !status || status.hasAccepted || dismissed) return null;

  const deadline = status.terminationEffectiveAt;
  // Past the deadline the contract is over, so there is nothing left to keep
  // working with and the way past this dialogue closes.
  const deadlinePassed = deadline !== null && new Date(deadline).getTime() <= Date.now();

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-consent-title"
    >
      <div className="w-full max-w-lg bg-panel border border-border rounded-2xl shadow-xl p-6">
        {step === 'consent' ? (
          <>
            <h2 id="terms-consent-title" className="text-xl font-semibold text-text-primary mb-3">
              Unsere AGB haben sich geändert
            </h2>
            <p className="text-text-secondary mb-4 leading-relaxed">Platzhalter – eigenen Hinweistext einsetzen.</p>
            {/* A period already runs, and the notice email named the date. Saying
                so only to those who click "Nicht zustimmen" would leave everyone
                else to learn it from the mail alone. */}
            {deadline && !deadlinePassed && (
              <p className="text-text-secondary mb-4 leading-relaxed">Platzhalter – eigenen Hinweistext einsetzen ({formatDate(deadline)}).</p>
            )}
            <a
              href="/legal/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline mb-6"
            >
              Neue AGB ansehen
              <ExternalLink className="w-4 h-4" />
            </a>

            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                variant="cta"
                size="md"
                onClick={accept}
                disabled={isSubmitting}
                isLoading={isSubmitting}
                className="flex-1"
              >
                Zustimmen und weiter
              </Button>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setStep('consequence')}
                disabled={isSubmitting}
              >
                Nicht zustimmen
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3 mb-3">
              <AlertTriangle className="w-5 h-5 text-orange-500 mt-1 shrink-0" />
              <h2 id="terms-consent-title" className="text-xl font-semibold text-text-primary">
                Ohne Zustimmung endet dein Vertrag
              </h2>
            </div>

            <div className="text-text-secondary mb-6 leading-relaxed space-y-3">
              {deadlinePassed ? (
                <>
                  <p>Platzhalter – eigenen Hinweistext einsetzen ({formatDate(deadline!)}).</p>
                  <p>Platzhalter – eigenen Hinweistext einsetzen.</p>
                </>
              ) : deadline ? (
                <>
                  <p>Platzhalter – eigenen Hinweistext einsetzen ({formatDate(deadline)}).</p>
                  <p>Platzhalter – eigenen Hinweistext einsetzen.</p>
                </>
              ) : (
                /* No date yet — notice has not gone out. Saying "until then"
                   without naming a day would refer to nothing, and calling the
                   termination declared would claim a notice nobody received. */
                <>
                  <p>Platzhalter – eigenen Hinweistext einsetzen.</p>
                  <p>Platzhalter – eigenen Hinweistext einsetzen.</p>
                </>
              )}
              {/* Wording follows the notice email, so the two say the same thing
                  about the same termination. Past the deadline there is nothing
                  left to make void — then consent starts a fresh contract. */}
              {deadlinePassed ? (
                <p>Platzhalter – eigenen Hinweistext einsetzen.</p>
              ) : (
                <p>Platzhalter – eigenen Hinweistext einsetzen.</p>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <Button
                variant="cta"
                size="md"
                onClick={accept}
                disabled={isSubmitting}
                isLoading={isSubmitting}
              >
                Doch zustimmen
              </Button>
              {deadlinePassed ? (
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void signOut()}
                  disabled={isSubmitting}
                >
                  Abmelden
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setDismissed(true)}
                  disabled={isSubmitting}
                >
                  Später entscheiden
                </Button>
              )}
              <button
                type="button"
                onClick={() => router.push('/settings/account')}
                disabled={isSubmitting}
                className="text-sm text-text-muted hover:text-text-secondary underline underline-offset-4"
              >
                Jetzt beenden und Restguthaben erstatten lassen
              </button>
            </div>
          </>
        )}

        {isSubmitting && (
          <p className="flex items-center gap-2 text-sm text-text-muted mt-4">
            <Loader2 className="w-4 h-4 animate-spin" />
            Einen Moment …
          </p>
        )}
      </div>
    </div>
  );
}
