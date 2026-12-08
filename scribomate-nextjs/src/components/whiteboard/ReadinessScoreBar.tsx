/**
 * ReadinessScoreBar Component
 *
 * Compact pill-style progress indicator for the sidepanel header.
 * Design: "Ready [===gradient bar===] 70%"
 *
 * Based on mockups in test dark.html / test light.html
 */

import React from 'react';
import { cn } from '@/lib/utils';

interface ReadinessScoreBarProps {
  score: number; // 0.0 to 1.0
  className?: string;
}

export function ReadinessScoreBar({ score, className }: ReadinessScoreBarProps) {
  const percentage = Math.round(score * 100);

  return (
    <div
      data-tour="whiteboard-readiness"
      className={cn(
        'flex items-center gap-3 px-3 py-1.5 rounded-full',
        'bg-surface',
        'border border-border',
        'shadow-sm',
        className
      )}
    >
      {/* Label */}
      <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
        Ready
      </span>

      {/* Progress Bar Container */}
      <div className="w-24 h-1.5 rounded-full overflow-hidden bg-highlight">
        <div
          className={cn(
            'h-full transition-all duration-500 ease-out rounded-full',
            'bg-gradient-to-r from-violet-500 to-fuchsia-500',
            'dark:shadow-[0_0_10px_rgba(139,92,246,0.5)]'
          )}
          style={{ width: `${percentage}%` }}
        />
      </div>

      {/* Percentage */}
      <span className="text-xs font-mono font-medium text-violet-600 dark:text-violet-300">
        {percentage}%
      </span>
    </div>
  );
}

export default ReadinessScoreBar;
