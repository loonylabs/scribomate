'use client';

/**
 * CacheAwareLink — drop-in replacement for Next/Link that visually disables
 * itself when offline AND the target route is not in the SW cache. Click
 * fires a toast instead of navigating in that state.
 *
 * Use this for Server-Component-rendered lists of links to dynamic content
 * (blog cards, channel cards, etc.) where each item's cache-state needs to
 * be checked at render time. The hook + this wrapper run client-side after
 * hydration; until the first cache probe resolves we render optimistically
 * enabled (1 frame of false-positive clickable beats grey flash).
 */

import React from 'react';
import Link from 'next/link';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { useIsRouteCached } from '@/lib/hooks/pwa/useIsRouteCached';
import { useToast } from '@/lib/hooks/useToast';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import { cn } from '@/lib/utils/cn';

interface CacheAwareLinkProps {
  href: string;
  children: React.ReactNode;
  className?: string;
  /** Optional title attribute when enabled (passed through). */
  title?: string;
  /** ARIA-label override; defaults to the disabled-tooltip when blocked. */
  ariaLabel?: string;
}

export function CacheAwareLink({
  href,
  children,
  className,
  title,
  ariaLabel,
}: CacheAwareLinkProps) {
  const t = usePwaT();
  const { isOnline } = useOnlineStatus();
  // Only probe the cache when offline — online we always want the link live.
  const { isCached } = useIsRouteCached(!isOnline ? href : null);
  const toast = useToast();

  const blocked = !isOnline && !isCached;

  if (blocked) {
    const tooltip = t('pwa.offline.disabled.bookNotCached');
    return (
      <a
        href={href}
        role="link"
        aria-disabled="true"
        aria-label={ariaLabel ?? tooltip}
        title={tooltip}
        className={cn(className, 'opacity-50 cursor-not-allowed')}
        onClick={(e) => {
          e.preventDefault();
          toast.warning(tooltip);
        }}
      >
        {children}
      </a>
    );
  }

  return (
    <Link href={href} className={className} title={title} aria-label={ariaLabel}>
      {children}
    </Link>
  );
}
