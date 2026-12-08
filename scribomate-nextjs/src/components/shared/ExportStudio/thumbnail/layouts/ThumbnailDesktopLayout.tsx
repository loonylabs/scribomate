/**
 * ThumbnailDesktopLayout - Desktop/Tablet layout wrapper for the thumbnail modal.
 *
 * - xl+: 3-panel (Gallery rail · Stage · Controls)
 * - md–xl: 2-panel (Stage · Controls), Gallery as horizontal strip under Stage
 *
 * The component itself is a layout shell. All content is provided via slots.
 */

'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface ThumbnailDesktopLayoutProps {
  header: React.ReactNode;
  galleryRail?: React.ReactNode;
  galleryStrip?: React.ReactNode;
  stage: React.ReactNode;
  controls: React.ReactNode;
  footer: React.ReactNode;
  /** Extra class for the outer modal container */
  className?: string;
}

export function ThumbnailDesktopLayout({
  header,
  galleryRail,
  galleryStrip,
  stage,
  controls,
  footer,
  className,
}: ThumbnailDesktopLayoutProps) {
  return (
    <div className={cn('fixed inset-0 z-50 flex flex-col bg-panel', className)}>
      {header}

      <div className="flex-1 min-h-0 flex">
        {galleryRail && (
          <aside className="hidden xl:flex w-[140px] shrink-0 border-r border-border overflow-y-auto">
            {galleryRail}
          </aside>
        )}

        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-auto">{stage}</div>
          {galleryStrip && (
            <div className="xl:hidden border-t border-border shrink-0">{galleryStrip}</div>
          )}
        </main>

        <aside className="w-[440px] xl:w-[480px] shrink-0 border-l border-border overflow-y-auto min-w-0">
          {controls}
        </aside>
      </div>

      {footer}
    </div>
  );
}
