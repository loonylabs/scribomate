'use client';

import { RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/contexts/AuthContext';
import { cn } from '@/lib/utils';

export interface ReconnectGDriveBannerProps {
  /** Compact inline variant for small slots (replaces a single player). */
  compact?: boolean;
  /** Called when the user clicks reconnect; defaults to `signInWithGoogle`. */
  onReconnect?: () => void;
  className?: string;
}

/**
 * Banner shown when a media component cannot resolve its asset because the
 * user has no valid Google Drive OAuth token.
 *
 * This is the replacement for the old "silent proxy fallback" behavior —
 * we now tell the user exactly what's wrong and how to fix it.
 */
export function ReconnectGDriveBanner({
  compact = false,
  onReconnect,
  className,
}: ReconnectGDriveBannerProps) {
  const { t } = useTranslation();
  const { signInWithGoogle } = useAuth();

  const handleClick = () => {
    if (onReconnect) {
      onReconnect();
    } else {
      void signInWithGoogle();
    }
  };

  if (compact) {
    return (
      <div
        className={cn(
          'flex items-center gap-2 px-3 py-2 rounded-md bg-panel border border-border text-sm',
          className,
        )}
        role="status"
      >
        <span className="text-text-muted">
          {t('storage.gdriveReconnectCompact', 'Google Drive-Verbindung abgelaufen')}
        </span>
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1 text-accent-violet underline hover:text-accent-violet/80 transition-colors"
        >
          <RefreshCw className="w-3 h-3" />
          {t('storage.gdriveReconnectAction', 'Neu verbinden')}
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 p-6 rounded-lg bg-panel border border-border text-center',
        className,
      )}
      role="status"
    >
      <RefreshCw className="w-6 h-6 text-accent-violet" aria-hidden="true" />
      <div>
        <p className="text-text-primary font-medium">
          {t('storage.gdriveReconnectTitle', 'Google Drive-Verbindung fehlt oder ist abgelaufen')}
        </p>
        <p className="text-text-muted text-sm mt-1">
          {t(
            'storage.gdriveReconnectBody',
            'Wir brauchen kurz erneut Zugriff auf dein Google Drive, um deine Dateien anzuzeigen.',
          )}
        </p>
      </div>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-accent-violet/10 hover:bg-accent-violet/20 border border-accent-violet/20 text-accent-violet font-medium transition-colors"
      >
        <RefreshCw className="w-4 h-4" />
        {t('storage.gdriveReconnectAction', 'Neu verbinden')}
      </button>
    </div>
  );
}
