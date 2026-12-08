'use client';

/**
 * OfflineBookStatusIcon — tiny indicator showing whether a book is
 * available offline. Used on Dashboard book cards next to the title.
 *
 * Renders nothing for books that aren't downloaded — clean dashboard
 * for the 99% case, gentle indicator for the few with offline copies.
 */

import React from 'react';
import { Check, CloudOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useOfflineBookStatus } from '@/lib/hooks/pwa/useOfflineBookStatus';
import { useOfflineReadStatus } from '@/lib/hooks/pwa/useOfflineReadStatus';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';

export interface OfflineBookStatusIconProps {
  bookId: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Three-state visual:
 *   - Audio downloaded (explicit) → mint check ("offline-verfügbar",
 *     "available offline")
 *   - Read-cached but no audio → no icon (clean cards for the common case;
 *     "lesbar offline" ("readable offline") is the default expectation once
 *     the user visited the book online once)
 *   - Neither AND user is offline → red crossed cloud ("nicht offline
 *     verfügbar", "not available offline")
 *   - Online + nothing cached → no icon (avoid noise)
 */
export function OfflineBookStatusIcon({
  bookId,
  size = 'sm',
  className,
}: OfflineBookStatusIconProps) {
  const { isDownloaded } = useOfflineBookStatus(bookId);
  const { isReadable } = useOfflineReadStatus(bookId);
  const { isOnline } = useOnlineStatus();

  if (isDownloaded) {
    return (
      <span
        title="Offline verfügbar (Hören)"
        className={cn(
          'inline-flex items-center justify-center rounded-full bg-mint-500/15 text-mint-600 dark:text-mint-400',
          size === 'sm' ? 'w-4 h-4' : 'w-5 h-5',
          className,
        )}
      >
        <Check className={size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
      </span>
    );
  }

  // Read-cached → no badge. Card is fully usable, the green-check icon
  // would create noise for the common case.
  if (isReadable) return null;

  // Neither audio nor read cache → only flag when actually offline.
  if (!isOnline) {
    return (
      <span
        title="Nicht offline verfügbar"
        className={cn(
          'inline-flex items-center justify-center rounded-full bg-red-500/15 text-red-600 dark:text-red-400',
          size === 'sm' ? 'w-4 h-4' : 'w-5 h-5',
          className,
        )}
      >
        <CloudOff className={size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
      </span>
    );
  }
  return null;
}
