'use client';

// src/components/layout/HeadroomWrapper.tsx
/**
 * HeadroomWrapper - Sticky container that hides on scroll-down and
 * reappears on scroll-up (headroom pattern).
 *
 * Wraps content (e.g. CommandInput, ChatInput) and manages visibility
 * via CSS transform for GPU-accelerated animation. No layout reflow.
 *
 * Usage:
 *   const headroomRef = useRef<HeadroomHandle>(null);
 *   <div ref={scrollRef} className="overflow-y-auto">
 *     <HeadroomWrapper ref={headroomRef} scrollRef={scrollRef}>
 *       <ChatInput ... />
 *     </HeadroomWrapper>
 *     <div>...scrollable content...</div>
 *   </div>
 *   // Imperative: headroomRef.current?.show()
 */

import React, { RefObject, forwardRef, useImperativeHandle } from 'react';
import { useHeadroom, UseHeadroomOptions } from './hooks/useHeadroom';
import { cn } from '@/lib/utils';

export interface HeadroomHandle {
  show: () => void;
}

export interface HeadroomWrapperProps {
  /** Ref to the scroll container */
  scrollRef: RefObject<HTMLElement | null>;
  children: React.ReactNode;
  /** Additional className for the wrapper */
  className?: string;
  /** Options passed to useHeadroom (thresholds, disabled) */
  options?: Omit<UseHeadroomOptions, 'scrollRef'>;
}

export const HeadroomWrapper = forwardRef<HeadroomHandle, HeadroomWrapperProps>(
  ({ scrollRef, children, className, options }, ref) => {
    const { isVisible, show } = useHeadroom({ scrollRef, ...options });

    useImperativeHandle(ref, () => ({ show }), [show]);

    return (
      <div
        className={cn(
          'sticky top-0 z-20 transition-transform duration-200 ease-out',
          'bg-background',
          !isVisible && '-translate-y-full',
          className
        )}
      >
        {children}
      </div>
    );
  }
);

HeadroomWrapper.displayName = 'HeadroomWrapper';

export default HeadroomWrapper;
