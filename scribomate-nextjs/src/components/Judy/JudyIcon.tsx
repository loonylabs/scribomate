/**
 * JudyIcon - Floating icon in the bottom-right corner
 *
 * Features:
 * - Pulsing animation when a tip is available
 * - Red notification dot when there's an unread tip
 * - Click to open Judy drawer
 * - Mobile-only vertical drag (see useDraggableJudy)
 */
'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface JudyIconProps {
  hasTip: boolean;
  /** Reactive help is available on this page (Mira FAQ) but hasn't been opened yet. */
  showHelpDot?: boolean;
  onClick: () => void;
  /** Mobile drag override: when set, replaces default `bottom-6` with absolute `top` */
  dragTop?: number;
  isDragging?: boolean;
  /** Set true by the drag hook when a touch crossed the drag threshold; click is suppressed once. */
  wasDraggedRef?: React.RefObject<boolean>;
  ref?: React.Ref<HTMLDivElement>;
}

export function JudyIcon({
  hasTip,
  showHelpDot = false,
  onClick,
  dragTop,
  isDragging,
  wasDraggedRef,
  ref,
}: JudyIconProps) {
  const { t } = useTranslation();

  // The dot signals "something to look at": an active tip OR unopened reactive
  // help. The avatar-wide pulse stays reserved for an active tip (more assertive).
  const showDot = hasTip || showHelpDot;

  const dragStyle = dragTop !== undefined
    ? { top: `${dragTop}px`, bottom: 'auto' as const }
    : undefined;

  const handleClick = () => {
    if (wasDraggedRef?.current) {
      wasDraggedRef.current = false;
      return;
    }
    onClick();
  };

  return (
    <div
      ref={ref}
      className={cn(
        // Mobile default (< lg): bottom-4 right-2 — pulled in compared to desktop.
        // Desktop (>= lg): bottom-6 right-6. Tailwind (not JS) so SSR matches.
        // Numeric source of truth: LAYOUT_CONFIG.floatingAvatar.{mobile,desktop}.
        'fixed bottom-4 right-2 lg:bottom-6 lg:right-6 z-40',
        // touch-action:none stops browser pan/zoom from hijacking the drag.
        // No-op on desktop since touch events don't fire there anyway.
        'touch-none'
      )}
      style={dragStyle}
    >
      <button
        onClick={handleClick}
        aria-label={t('judy.aria.openButton')}
        className={cn(
          // Base styles
          'relative inline-flex items-center justify-center',
          'w-14 h-14 rounded-full',
          'bg-accent shadow-lg',
          'hover:shadow-xl hover:scale-105',
          'transition-all duration-200',
          // Pulse animation when tip is available
          hasTip && 'animate-judy-pulse',
          isDragging && 'cursor-grabbing scale-105'
        )}
      >
        {/* Fox emoji */}
        <span className="text-3xl" role="img" aria-label={t('judy.aria.fox')}>
          🦊
        </span>

        {/* Notification dot — pinging ring + solid dot when there's something to see */}
        {showDot && (
          <span className="absolute -top-0.5 -right-0.5 flex w-4 h-4">
            <span className="absolute inline-flex w-full h-full rounded-full bg-danger opacity-75 animate-ping" />
            <span className="relative inline-flex w-4 h-4 rounded-full bg-danger border-2 border-panel" />
          </span>
        )}
      </button>
    </div>
  );
}

export default JudyIcon;
