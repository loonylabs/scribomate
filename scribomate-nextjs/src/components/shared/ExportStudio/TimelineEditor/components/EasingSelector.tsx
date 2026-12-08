'use client';

/**
 * EasingSelector Component
 *
 * Selector for animation easing functions.
 * Shows visual representation of each easing curve.
 *
 * Story 4: Animation System
 */

import React from 'react';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { EasingSelectorProps, EasingType } from '../TimelineEditor.types';
import { EASING_OPTIONS } from '../config/animationPresets';

/**
 * Simple SVG easing curve visualizations.
 */
function EasingCurve({ type }: { type: EasingType }) {
  const paths: Record<EasingType, string> = {
    'linear': 'M 2 18 L 18 2',
    'ease-in': 'M 2 18 Q 16 18 18 2',
    'ease-out': 'M 2 18 Q 2 4 18 2',
    'ease-in-out': 'M 2 18 C 8 18 12 2 18 2',
  };

  return (
    <svg viewBox="0 0 20 20" className="w-5 h-5">
      <path
        d={paths[type]}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * EasingSelector allows selection of animation easing functions.
 * Displays as segmented buttons with curve previews.
 */
export function EasingSelector({ value, onChange }: EasingSelectorProps) {
  return (
    <div className="grid grid-cols-4 gap-1">
      {EASING_OPTIONS.map((option) => (
        <RichTooltip key={option.value} content={option.description} size="compact">
          <button
            type="button"
            onClick={() => onChange(option.value)}
            className={`
              flex flex-col items-center gap-1 px-2 py-2 rounded-md
              transition-colors text-center border
              ${value === option.value
                ? 'bg-accent-violet/15 border-accent-violet text-accent-violet'
                : 'bg-surface border-transparent text-text-secondary hover:bg-highlight-hover'
              }
            `}
          >
            <EasingCurve type={option.value} />
            <span className="text-xs font-medium leading-tight">
              {option.label.replace(' ', '\n').split('\n')[0]}
            </span>
          </button>
        </RichTooltip>
      ))}
    </div>
  );
}
