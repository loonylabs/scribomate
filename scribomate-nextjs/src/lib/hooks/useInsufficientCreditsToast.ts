'use client';

/**
 * useInsufficientCreditsToast — centralised UX for 402 / INSUFFICIENT_CREDITS.
 *
 * Every `/initiate`-pipeline that runs against the credit reservation RPC can
 * surface a 402 with `error.code === 'INSUFFICIENT_CREDITS'`. Before this hook
 * existed, 6+ call sites handled that response differently — raw JSON-body
 * leak, generic Error-throw, inline amber banner, plain toast without CTA.
 *
 * This hook unifies the UX: a warning-toast with `quotaInfo` and an action
 * button that navigates to `/credit-packages`. Call sites pass either the
 * `ApiError` from `parseApiErrorResponse` or an `unknown` from a `catch`
 * block — the hook narrows internally via `asInsufficientCredits`.
 *
 * Return value is `boolean`: `true` if the error was an insufficient-credits
 * case and a toast was shown, `false` otherwise. Call sites use the boolean
 * to decide whether to fall through to their generic error rendering.
 *
 *   const notifyCredits = useInsufficientCreditsToast();
 *   const apiError = await parseApiErrorResponse(res);
 *   if (notifyCredits(apiError)) return;
 *   // ...fall through to generic error handling
 */

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useToastContext } from '@/lib/contexts/ToastContext';
import {
  asInsufficientCredits,
  type ApiError,
} from '@/lib/api/parseApiError';

export function useInsufficientCreditsToast() {
  const router = useRouter();
  const { showToast } = useToastContext();
  const { t } = useTranslation();

  return useCallback(
    (error: ApiError | unknown): boolean => {
      const info = asInsufficientCredits(error);
      if (!info) return false;

      const required = info.creditsRequired.toLocaleString();
      const available = info.creditsRemaining.toLocaleString();

      showToast({
        type: 'warning',
        title: t('errors.insufficientCredits.title', 'Nicht genug Credits'),
        message: t('errors.insufficientCredits.message', {
          required,
          available,
          defaultValue: `Du brauchst ${required} Credits — verfügbar: ${available}.`,
        }),
        duration: 8000,
        quotaInfo: {
          creditsRequired: info.creditsRequired,
          creditsRemaining: info.creditsRemaining,
        },
        action: {
          label: t('errors.insufficientCredits.cta', 'Credits kaufen'),
          onPress: () => router.push('/credit-packages'),
        },
      });

      return true;
    },
    [router, showToast, t]
  );
}
