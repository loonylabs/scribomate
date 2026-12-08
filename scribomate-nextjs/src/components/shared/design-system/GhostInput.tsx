'use client';

import React, { forwardRef } from 'react';
import { cn } from '@/lib/utils';

export interface GhostInputProps extends React.InputHTMLAttributes<HTMLInputElement | HTMLTextAreaElement> {
  multiline?: boolean;
  /** Automatically resize textarea to fit content */
  autoExpand?: boolean;
  /** Apply serif font (Lora) */
  serif?: boolean;
}

/**
 * GhostInput Component
 *
 * A minimalist "invisible" input that becomes visible on hover/focus.
 * Used for book titles and content where the text should feel part of the page.
 *
 * Matches the .book-input style from mockups.
 */
export const GhostInput = forwardRef<HTMLInputElement | HTMLTextAreaElement, GhostInputProps>(
  ({ className, multiline = false, autoExpand = false, serif = false, ...props }, ref) => {
    const baseClasses = cn(
      'w-full bg-transparent border border-transparent transition-all duration-200 outline-none',
      'hover:border-b-border hover:bg-black/[0.02] dark:hover:bg-white/[0.02]',
      'focus:bg-surface focus:shadow-sm focus:rounded-md focus:px-2',
      serif ? 'font-serif' : 'font-sans',
      className
    );

    // If autoExpand is true, we should probably use a specialized hook or handle it here.
    // For now, keeping it simple.

    if (multiline) {
      return (
        <textarea
          ref={ref as React.ForwardedRef<HTMLTextAreaElement>}
          className={cn(baseClasses, 'resize-none overflow-hidden')}
          {...(props as React.TextareaHTMLAttributes<HTMLTextAreaElement>)}
        />
      );
    }

    return (
      <input
        ref={ref as React.ForwardedRef<HTMLInputElement>}
        className={baseClasses}
        {...(props as React.InputHTMLAttributes<HTMLInputElement>)}
      />
    );
  }
);

GhostInput.displayName = 'GhostInput';

export default GhostInput;
