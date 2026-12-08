'use client';

/**
 * PasswordLoginForm — email + password sign-in below the Google button.
 *
 * Renders only when the `passwordLogin` feature flag is on
 * (NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=true). Hosted builds leave it off and stay
 * Google-only; a local clone turns it on to sign in with the seeded test users
 * without a Google OAuth client. See `@/lib/auth/passwordSignIn` for why the
 * credentials are checked on a separate client.
 *
 * Consent follows the Google button exactly (§ 305 BGB): the host's TosCheckbox
 * must be ticked, the pending-terms flag is set before the session exists, and
 * AuthContext records the acceptance once the user is signed in. A failed
 * attempt withdraws the flag again, so it cannot ride along on a later login.
 *
 * After success the page is reloaded at the return target, which is what the
 * OAuth callback's redirect does too: server components and the proxy see the
 * new session cookie, and `/` forwards approved users to the dashboard.
 */

import React, { useCallback, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system';
import { isFeatureEnabled } from '@/lib/config/featureFlags';
import { createClient } from '@/lib/supabase/client';
import { complianceService } from '@/lib/services/compliance.service';
import {
  getPasswordProbeClient,
  signInWithPasswordChecked,
  toSafeInternalPath,
  type PasswordSignInOutcome,
} from '@/lib/auth/passwordSignIn';
import { logger } from '@/lib/logging';

/** Written by AuthContext.openLoginDialog (e.g. for `/?login=true&returnUrl=…`). */
const RETURN_URL_KEY = 'scribomate-login-return-url';

type FailureKind = Exclude<PasswordSignInOutcome['kind'], 'signed-in'>;

interface PasswordLoginFormProps {
  /** State of the host's TosCheckbox — the same one that gates the Google button. */
  tosAccepted: boolean;
  /** Called on a submit without consent, so the host can highlight its checkbox. */
  onTosMissing: () => void;
  /** Where to go after sign-in. Default: the stored dialog return URL, else this page. */
  returnTo?: string;
  /** Navigation after sign-in. Default: full page load at the target. */
  onSignedIn?: (target: string) => void;
}

function resolveTarget(returnTo: string | undefined): string {
  if (returnTo) return toSafeInternalPath(returnTo);
  if (typeof window === 'undefined') return '/';
  const stored = sessionStorage.getItem(RETURN_URL_KEY);
  return toSafeInternalPath(stored ?? `${window.location.pathname}${window.location.search}`);
}

function reloadAt(target: string): void {
  window.location.assign(target);
}

const inputClassName =
  'w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary ' +
  'placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary/50 ' +
  'disabled:opacity-50';

export function PasswordLoginForm({
  tosAccepted,
  onTosMissing,
  returnTo,
  onSignedIn = reloadAt,
}: PasswordLoginFormProps) {
  const { t } = useTranslation();
  const emailId = useId();
  const passwordId = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [failure, setFailure] = useState<FailureKind | null>(null);

  const handleSubmit = useCallback(
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!tosAccepted) {
        onTosMissing();
        return;
      }

      setIsSubmitting(true);
      setFailure(null);
      // Read before signing in: GlobalLoginModal consumes the stored return URL
      // as soon as the session appears.
      const target = resolveTarget(returnTo);

      let outcome: PasswordSignInOutcome;
      try {
        await complianceService.markTosPendingAcceptance();
        outcome = await signInWithPasswordChecked(email, password, {
          probe: getPasswordProbeClient(),
          app: createClient(),
        });
      } catch (error) {
        logger.error('Password sign-in threw', { context: 'PasswordLoginForm', error: String(error) });
        outcome = { kind: 'failed' };
      }

      if (outcome.kind === 'signed-in') {
        logger.info('Password sign-in successful', { context: 'PasswordLoginForm' });
        // Stay in the submitting state: the page is about to reload.
        onSignedIn(target);
        return;
      }

      logger.warn('Password sign-in refused', {
        context: 'PasswordLoginForm',
        metadata: { outcome: outcome.kind },
      });
      await complianceService.clearPendingTosAcceptance();
      setFailure(outcome.kind);
      setIsSubmitting(false);
    },
    [tosAccepted, onTosMissing, returnTo, email, password, onSignedIn],
  );

  // Build-time constant (NEXT_PUBLIC_*), so server and client render agree.
  if (!isFeatureEnabled('passwordLogin')) return null;

  const failureText: Record<FailureKind, string> = {
    'invalid-credentials': t('auth.password.invalidCredentials', 'Wrong email or password.'),
    'email-not-confirmed': t(
      'auth.password.emailNotConfirmed',
      'This email address has not been confirmed yet.',
    ),
    'pending-approval': t(
      'auth.password.pendingApproval',
      'This account has not been approved yet. An admin can approve it under Admin → Beta Users.',
    ),
    failed: t('auth.password.failed', 'Sign-in failed. Please try again.'),
  };

  return (
    <div>
      <div className="flex items-center gap-3 my-5" aria-hidden="true">
        <div className="flex-1 h-px bg-border" />
        <span className="text-xs uppercase tracking-wide text-text-muted">
          {t('auth.password.divider', 'or')}
        </span>
        <div className="flex-1 h-px bg-border" />
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label htmlFor={emailId} className="block text-sm font-medium text-text-secondary mb-1">
            {t('auth.password.emailLabel', 'Email')}
          </label>
          <input
            id={emailId}
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isSubmitting}
            className={inputClassName}
          />
        </div>
        <div>
          <label htmlFor={passwordId} className="block text-sm font-medium text-text-secondary mb-1">
            {t('auth.password.passwordLabel', 'Password')}
          </label>
          <input
            id={passwordId}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isSubmitting}
            className={inputClassName}
          />
        </div>

        {failure && (
          <p role="alert" className="text-sm text-danger">
            {failureText[failure]}
          </p>
        )}

        <Button
          type="submit"
          variant="cta"
          size="lg"
          fullWidth
          disabled={!tosAccepted}
          isLoading={isSubmitting}
          className="rounded-xl"
        >
          {t('auth.password.submit', 'Sign in with email')}
        </Button>
      </form>
    </div>
  );
}

export default PasswordLoginForm;
