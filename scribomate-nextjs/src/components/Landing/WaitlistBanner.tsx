'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/contexts/AuthContext';
import { Clock, X } from 'lucide-react';

/**
 * Waitlist status banner for pending users.
 * Shows personalized greeting and waitlist status message.
 * Dismissible per session (reappears on refresh).
 *
 * @since Story uf02: Pending User Experience
 */
export function WaitlistBanner() {
  const { t } = useTranslation();
  const { displayName, user } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  const greeting = displayName || user?.email?.split('@')[0] || '';

  return (
    <div className="relative bg-panel border-b border-border px-6 py-4">
      <div className="max-w-4xl mx-auto flex items-center gap-4">
        {/* Icon */}
        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-violet-500/10 flex items-center justify-center">
          <Clock className="w-5 h-5 text-violet-500" />
        </div>

        {/* Message */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-text-primary">
            {t('beta.bannerGreeting', {
              name: greeting,
              defaultValue: `Welcome, ${greeting}!`,
            })}
          </p>
          <p className="text-xs text-text-secondary">
            {t(
              'beta.bannerStatus',
              'Your account is on the waitlist. We\'ll notify you when beta access is available. Meanwhile, explore our content!'
            )}
          </p>
        </div>

        {/* Dismiss */}
        <button
          onClick={() => setDismissed(true)}
          className="flex-shrink-0 p-1 rounded-full text-text-muted hover:text-text-primary transition-colors"
          aria-label={t('common.dismiss')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
