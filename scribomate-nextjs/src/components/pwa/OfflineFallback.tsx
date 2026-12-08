'use client';

/**
 * OfflineFallback — uniform page-level offline placeholder. Use when a
 * route cannot be sensibly cached (e.g. live data, payment flows) and the
 * user lands there while offline.
 *
 * Mounted either:
 *   - as a Server-Component fallback after a try/catch on data fetch
 *   - as a Client-Component conditional render
 *
 * In Server-Components, pass a translated title/body explicitly since the
 * server has no useTranslation hook at this layer.
 */

import React from 'react';
import { CloudOff, ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { usePwaT } from '@/lib/i18n/pwaFallback';

interface OfflineFallbackProps {
  /** Override the default title. */
  title?: string;
  /** Override the default body text. */
  body?: string;
  /** Override the back-button label. */
  backLabel?: string;
  /** Hide the back-button. */
  hideBack?: boolean;
}

export function OfflineFallback({
  title,
  body,
  backLabel,
  hideBack,
}: OfflineFallbackProps) {
  const t = usePwaT();
  const router = useRouter();

  return (
    <div className="flex flex-col items-center justify-center gap-4 px-6 py-16 text-center text-text-primary">
      <CloudOff className="w-12 h-12 text-text-muted" aria-hidden="true" />
      <h1 className="text-xl font-semibold">
        {title ?? t('pwa.offline.fallback.title')}
      </h1>
      <p className="max-w-md text-sm text-text-secondary">
        {body ?? t('pwa.offline.fallback.body')}
      </p>
      {!hideBack && (
        <button
          type="button"
          onClick={() => router.back()}
          className="mt-2 inline-flex items-center gap-2 rounded-md border border-border bg-panel px-4 py-2 text-sm hover:bg-highlight-hover"
        >
          <ArrowLeft className="w-4 h-4" />
          {backLabel ?? t('pwa.offline.fallback.back')}
        </button>
      )}
    </div>
  );
}

/**
 * OfflineGate — wraps children and shows OfflineFallback when offline.
 * Use as a top-level wrapper on Client-Component pages that cannot function
 * without internet (Billing, Referrals, Partner-Dashboard, Image-Gallery, …).
 */
export function OfflineGate({ children }: { children: React.ReactNode }) {
  const { isOnline } = useOnlineStatus();
  if (!isOnline) return <OfflineFallback />;
  return <>{children}</>;
}

/**
 * Server-friendly variant — no useTranslation, no useRouter. Use when
 * rendered inside a Server Component as a fallback. The "Back" button is
 * a regular link.
 */
interface OfflineFallbackServerProps {
  title: string;
  body: string;
  backLabel: string;
  backHref: string;
}

export function OfflineFallbackServer({
  title,
  body,
  backLabel,
  backHref,
}: OfflineFallbackServerProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 px-6 py-16 text-center text-text-primary">
      <CloudOff className="w-12 h-12 text-text-muted" aria-hidden="true" />
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="max-w-md text-sm text-text-secondary">{body}</p>
      <a
        href={backHref}
        className="mt-2 inline-flex items-center gap-2 rounded-md border border-border bg-panel px-4 py-2 text-sm hover:bg-highlight-hover"
      >
        <ArrowLeft className="w-4 h-4" />
        {backLabel}
      </a>
    </div>
  );
}
