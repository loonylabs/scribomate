'use client';

import React from 'react';
import { cn } from '@/lib/utils';

/**
 * SubPageHeader - Compact header for workflow/sub-pages
 *
 * Designed to fit within viewport without scrolling on standard screens.
 * Uses smaller typography (text-4xl/text-5xl vs text-6xl/text-7xl)
 * and tighter spacing (mb-8 vs mb-16) compared to landing page headers.
 *
 * Usage:
 * - Workflow steps (whiteboard/*, book-creator steps)
 * - Settings pages
 * - Sub-pages within a flow
 *
 * NOT for:
 * - Landing pages (use larger inline headers)
 * - Marketing pages
 */

export interface SubPageHeaderProps {
  /** Main title text */
  title: string;
  /** Optional subtitle/description */
  subtitle?: string;
  /** Show gradient divider line between title and subtitle */
  showDivider?: boolean;
  /** Gradient colors for divider (from-X to-Y) */
  dividerGradient?: string;
  /** Additional className for the container */
  className?: string;
  /** Title gradient className (for gradient text effect) */
  titleGradient?: string;
  /** Use solid color instead of gradient for title */
  titleSolid?: boolean;
}

export function SubPageHeader({
  title,
  subtitle,
  showDivider = true,
  dividerGradient = 'from-violet-600 to-cyan-500',
  className,
  titleGradient = 'from-gray-900 to-gray-600 dark:from-white dark:to-zinc-400',
  titleSolid = false,
}: SubPageHeaderProps) {
  return (
    <div className={cn('text-center mb-8', className)}>
      <h1
        className={cn(
          'text-4xl md:text-5xl font-serif font-bold mb-4 tracking-tight',
          titleSolid
            ? 'text-text-primary'
            : `bg-gradient-to-b ${titleGradient} bg-clip-text text-transparent`
        )}
      >
        {title}
      </h1>

      {showDivider && (
        <div
          className={cn(
            'h-[2px] w-20 mx-auto rounded-full mb-4',
            `bg-gradient-to-r ${dividerGradient}`
          )}
        />
      )}

      {subtitle && (
        <p className="text-lg text-text-secondary font-light max-w-2xl mx-auto leading-relaxed">
          {subtitle}
        </p>
      )}
    </div>
  );
}

export default SubPageHeader;
