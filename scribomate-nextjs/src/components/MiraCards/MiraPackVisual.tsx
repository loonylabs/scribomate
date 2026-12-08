'use client';

/**
 * MiraPackVisual — closed pack visual (clickable to open).
 *
 * Wax-seal look with a Lora "M" in the centre. A click triggers the
 * pack-open animation on the pack page.
 */

import React from 'react';
import { cn } from '@/lib/utils/cn';

interface MiraPackVisualProps {
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

export function MiraPackVisual({ onClick, disabled, className }: MiraPackVisualProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'relative w-60 h-80 rounded-2xl overflow-hidden',
        'bg-gradient-to-br from-violet-700 via-violet-900 to-purple-950',
        'shadow-[0_18px_40px_-12px_rgba(76,29,149,0.6),inset_0_1px_0_rgba(255,255,255,0.15)]',
        'flex flex-col items-center justify-center text-amber-100 transition-transform',
        !disabled && 'hover:scale-[1.02] active:scale-[0.98] cursor-pointer',
        disabled && 'opacity-60 cursor-not-allowed',
        className,
      )}
      aria-label="Mira Cards Päckchen öffnen"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 30% 20%, rgba(255,255,255,0.18) 0%, transparent 50%)',
        }}
      />
      <div className="font-serif italic text-7xl text-amber-200">M</div>
      <div className="font-serif text-lg mt-2 tracking-wider">Mira</div>
      <div className="text-xs mt-4 opacity-60 tracking-[0.2em]">TIPPEN ZUM ÖFFNEN</div>
    </button>
  );
}
