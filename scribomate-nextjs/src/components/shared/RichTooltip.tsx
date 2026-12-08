'use client';

import { type ReactNode, type CSSProperties, useRef, useState, useCallback, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

type TooltipPosition = 'top' | 'bottom';
type TooltipSize = 'compact' | 'default';

interface RichTooltipProps {
  /** Tooltip body — can be a string or structured ReactNode */
  content: ReactNode;
  /** Preferred position (default: 'bottom') — overridden when viewport space is insufficient */
  position?: TooltipPosition;
  /** 'compact' for short text labels, 'default' for structured content (default: 'default') */
  size?: TooltipSize;
  /** Additional classes on the tooltip panel (e.g. width overrides) */
  className?: string;
  /** Additional classes on the trigger wrapper span (e.g. 'w-full h-full' to fill parent) */
  triggerClassName?: string;
  /** The trigger element(s) */
  children: ReactNode;
}

const sizeClasses: Record<TooltipSize, string> = {
  compact: 'px-2 py-1 whitespace-nowrap text-xs',
  default: 'min-w-40 max-w-56 p-2 text-[10px] space-y-1',
};

const GAP = 6;
const MIN_VIEWPORT_GAP = 8;

/**
 * Positions the tooltip using actual measured dimensions — no estimates.
 *
 * Strategy (vertical):
 *  1. Preferred direction fits → use it
 *  2. Other direction fits → flip
 *  3. Neither fits → center on trigger, clamp to viewport bounds
 *
 * Strategy (horizontal):
 *  Right-align when trigger center is in the right half of the viewport, else left-align.
 *  Both clamped to stay within viewport.
 */
function computeStyle(
  trigger: DOMRect,
  tooltipH: number,
  tooltipW: number,
  preferred: TooltipPosition,
): CSSProperties {
  const spaceAbove = trigger.top;
  const spaceBelow = window.innerHeight - trigger.bottom;
  const needed = tooltipH + GAP;

  const fitsAbove = spaceAbove >= needed;
  const fitsBelow = spaceBelow >= needed;

  let top: number;
  if ((preferred === 'top' && fitsAbove) || (!fitsBelow && fitsAbove)) {
    top = trigger.top - GAP - tooltipH;
  } else if ((preferred === 'bottom' && fitsBelow) || (!fitsAbove && fitsBelow)) {
    top = trigger.bottom + GAP;
  } else {
    // Neither direction fits — center on the trigger and clamp
    const centered = trigger.top + trigger.height / 2 - tooltipH / 2;
    top = Math.max(MIN_VIEWPORT_GAP, Math.min(window.innerHeight - tooltipH - MIN_VIEWPORT_GAP, centered));
  }

  // Horizontal alignment
  const triggerCenterX = trigger.left + trigger.width / 2;
  let left = triggerCenterX > window.innerWidth / 2
    ? trigger.right - tooltipW   // right-align
    : trigger.left;              // left-align
  left = Math.max(MIN_VIEWPORT_GAP, Math.min(window.innerWidth - tooltipW - MIN_VIEWPORT_GAP, left));

  return { position: 'fixed', top, left, zIndex: 9999 };
}

// Hidden off-screen initial style — tooltip renders here so we can measure it
const HIDDEN: CSSProperties = { position: 'fixed', top: -9999, left: -9999, visibility: 'hidden', zIndex: -1 };

/**
 * Hover-activated tooltip with rich content support.
 *
 * Renders into a document.body portal (escapes overflow:hidden / stacking contexts).
 * Uses a two-pass approach: first render is invisible so the browser can calculate
 * actual dimensions; useLayoutEffect then computes the final position before paint.
 *
 * @example
 * <RichTooltip content="Copy" size="compact"><IconButton /></RichTooltip>
 * <RichTooltip content={<IntelligenceTooltipContent />} position="top"><Badge /></RichTooltip>
 */
export function RichTooltip({
  content,
  position: preferred = 'bottom',
  size = 'default',
  className,
  triggerClassName,
  children,
}: RichTooltipProps) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const pendingTriggerRect = useRef<DOMRect | null>(null);
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>(HIDDEN);

  const show = useCallback(() => {
    if (triggerRef.current) {
      pendingTriggerRect.current = triggerRef.current.getBoundingClientRect();
    }
    setStyle(HIDDEN);
    setOpen(true);
  }, []);

  const hide = useCallback(() => {
    setOpen(false);
    pendingTriggerRect.current = null;
  }, []);

  // After the tooltip is in the DOM (invisible), measure it and set the real position.
  // useLayoutEffect fires synchronously after DOM mutation, before the browser paints —
  // the user never sees the hidden state.
  useLayoutEffect(() => {
    if (!open || !tooltipRef.current || !pendingTriggerRect.current) return;
    const { height, width } = tooltipRef.current.getBoundingClientRect();
    setStyle(computeStyle(pendingTriggerRect.current, height, width, preferred));
    pendingTriggerRect.current = null;
  }, [open, preferred]);

  return (
    <span
      ref={triggerRef}
      className={`relative inline-flex ${triggerClassName ?? ''}`}
      onMouseEnter={show}
      onMouseLeave={hide}
    >
      {children}
      {open && createPortal(
        <span
          ref={tooltipRef}
          style={style}
          className={cn(
            sizeClasses[size],
            'rounded-lg bg-panel border border-border shadow-xl pointer-events-none',
            className,
          )}
        >
          {content}
        </span>,
        document.body,
      )}
    </span>
  );
}
