/**
 * OverflowDetector — Wraps a text area in preview templates to detect
 * when content overflows (i.e. would be clipped in the real EPUB).
 *
 * Shows a red gradient fade + warning indicator at the bottom when text
 * exceeds the available space, signaling the user to add a page break.
 *
 * Uses overflow-hidden to match actual EPUB rendering behavior
 * (EPUB fixed-layout pages do NOT scroll).
 *
 * IMPORTANT: Uses a single container div (not nested) so the parent's
 * height constraint (e.g. h-[40%]) is properly inherited for overflow
 * detection via scrollHeight > clientHeight.
 */

'use client';

import React, { useRef, useState, useEffect } from 'react';
import { Scissors } from 'lucide-react';
import { cn } from '@/lib/utils';

interface OverflowDetectorProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function OverflowDetector({ children, className, style }: OverflowDetectorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const check = () => {
      setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
    };

    check();

    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [children]);

  return (
    <div
      ref={containerRef}
      className={cn('relative', className)}
      style={{ ...style, overflow: 'hidden' }}
    >
      {children}

      {isOverflowing && (
        <>
          {/* Red gradient fade indicating clipped content */}
          <div
            className="absolute bottom-0 left-0 right-0 h-8 pointer-events-none"
            style={{
              background: 'linear-gradient(transparent, rgba(239, 68, 68, 0.35))',
            }}
          />
          {/* Warning badge */}
          <div className="absolute bottom-1 right-1 flex items-center gap-1 bg-red-500 text-white text-[9px] font-medium px-1.5 py-0.5 rounded-full shadow-sm pointer-events-none">
            <Scissors className="w-2.5 h-2.5" />
            <span>Overflow</span>
          </div>
        </>
      )}
    </div>
  );
}
