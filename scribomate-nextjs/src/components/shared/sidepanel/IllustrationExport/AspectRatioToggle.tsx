/**
 * AspectRatioToggle - Hover button to cycle through aspect ratios
 *
 * Cycles: 1:1 → 16:9 → 9:16 → 1:1
 *
 * @see Multi-Image Feature v1.0 + Aspect Ratio Control
 */

'use client';

import React from 'react';
import { Square, RectangleHorizontal, RectangleVertical } from 'lucide-react';

type AspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

interface AspectRatioToggleProps {
  /** Current aspect ratio */
  current: AspectRatio;
  /** Callback when aspect ratio changes */
  onChange: (newRatio: AspectRatio) => void;
  /** Disabled state */
  disabled?: boolean;
  /** Show always (not just on hover) */
  alwaysVisible?: boolean;
  /** Button position */
  position?: 'top-left' | 'bottom-left';
}

const ASPECT_RATIO_CYCLE: AspectRatio[] = ['1:1', '16:9', '9:16'];

const getNextAspectRatio = (current: AspectRatio): AspectRatio => {
  const index = ASPECT_RATIO_CYCLE.indexOf(current);
  const nextIndex = (index + 1) % ASPECT_RATIO_CYCLE.length;
  return ASPECT_RATIO_CYCLE[nextIndex];
};

const getIcon = (ratio: AspectRatio) => {
  if (ratio === '16:9' || ratio === '4:3') {
    return RectangleHorizontal;
  }
  if (ratio === '9:16' || ratio === '3:4') {
    return RectangleVertical;
  }
  return Square;
};

export function AspectRatioToggle({
  current,
  onChange,
  disabled = false,
  alwaysVisible = false,
  position = 'top-left',
}: AspectRatioToggleProps) {
  const Icon = getIcon(current);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!disabled) {
      const next = getNextAspectRatio(current);
      onChange(next);
    }
  };

  const positionClass = position === 'bottom-left' ? '-bottom-2 -left-2' : '-top-1.5 -left-1.5';

  return (
    <button
      onClick={handleClick}
      disabled={disabled}
      title={`Aspect Ratio: ${current}\nClick to cycle`}
      className={`absolute ${positionClass} w-5 h-5 flex items-center justify-center
                 bg-panel border border-border rounded-full shadow-md
                 transition-opacity hover:bg-highlight-hover disabled:cursor-not-allowed
                 ${alwaysVisible || disabled ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
      aria-label={`Change aspect ratio (current: ${current})`}
    >
      <Icon className="w-2.5 h-2.5 text-text-secondary" />
    </button>
  );
}
