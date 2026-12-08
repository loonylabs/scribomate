'use client';

import React from 'react';
import { InfinityIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface ExpirationBadgeProps {
  /** Expiration date as ISO string or Date object (null = no expiration) */
  expiresAt?: string | Date | null;
  /** Additional CSS classes */
  className?: string;
  /** Compact mode for tight spaces */
  compact?: boolean;
}

/**
 * Badge showing export expiration status.
 * Since GDrive exports no longer expire (GDS01), this now shows "Permanent"
 * when expiresAt is null/undefined. Callers already guard with `expiresAt &&`
 * so this component is effectively no longer rendered for new exports.
 */
export function ExpirationBadge({
  expiresAt,
  className = '',
  compact = false,
}: ExpirationBadgeProps) {
  const { t } = useTranslation();

  // No expiration — show permanent badge
  if (!expiresAt) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs bg-highlight border border-border text-text-secondary ${className}`}
      >
        <InfinityIcon className="w-3 h-3" />
        {!compact && <span>{t('expiration.permanent', 'Permanent')}</span>}
      </span>
    );
  }

  // Legacy: if somehow an expiresAt is still present, just show the date
  const expDate = new Date(expiresAt);
  const formattedDate = expDate.toLocaleDateString(undefined, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs bg-highlight border border-border text-text-secondary ${className}`}
    >
      <span>{formattedDate}</span>
    </span>
  );
}

export default ExpirationBadge;
