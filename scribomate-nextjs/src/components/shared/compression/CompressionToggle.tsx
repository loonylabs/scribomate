// src/components/shared/compression/CompressionToggle.tsx
'use client';

import React from 'react';
import { RichTooltip } from '@/components/shared/RichTooltip';

interface CompressionToggleProps {
  showCompressed: boolean;
  reductionPercentage?: number;
  onToggle: () => void;
}

/**
 * Toggle button for switching between raw and compressed view
 */
export function CompressionToggle({
  showCompressed,
  reductionPercentage,
  onToggle
}: CompressionToggleProps) {
  return (
    <RichTooltip content={showCompressed ? 'Switch to raw view' : 'Switch to compressed view'} size="compact">
    <button
      onClick={onToggle}
      className={`
        flex items-center gap-1.5 px-2.5 h-7 rounded-lg font-medium text-xs
        transition-all duration-200 border
        ${showCompressed
          ? 'border-emerald-300 dark:border-emerald-600/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
          : 'border-border text-text-secondary hover:bg-highlight'
        }
      `}
    >
      {/* Icon */}
      <span className="text-sm leading-none">
        {showCompressed ? '📦' : '📄'}
      </span>

      {/* Label */}
      <span className="leading-none">
        {showCompressed ? 'Compressed' : 'Raw'}
      </span>

      {/* Reduction Badge */}
      {showCompressed && reductionPercentage !== undefined && (
        <span className="px-1.5 py-0.5 rounded bg-white/25 text-[10px] font-bold leading-none">
          -{reductionPercentage}%
        </span>
      )}
    </button>
    </RichTooltip>
  );
}

export default CompressionToggle;
