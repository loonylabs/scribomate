/**
 * FloatingReadinessDisplay Component
 *
 * Responsive readiness score display for FloatingMenu.
 * - Full mode (horizontal): Shows "Ready [===gradient===] 70%" like ReadinessScoreBar
 * - Compact mode (vertical): Shows only "35%" as plain text
 */

import React from 'react';
import { cn } from '@/lib/utils';

interface FloatingReadinessDisplayProps {
  score: number; // 0.0 to 1.0
  mode: 'full' | 'compact';
  className?: string;
}

export function FloatingReadinessDisplay({ score, mode, className }: FloatingReadinessDisplayProps) {
  const percentage = Math.round(score * 100);

  if (mode === 'compact') {
    // Vertical mode: just the percentage as plain text
    return (
      <span
        className={cn(
          'text-xs font-medium text-text-secondary',
          className
        )}
        style={{
          writingMode: 'vertical-lr',
          textOrientation: 'mixed',
        }}
      >
        {percentage}%
      </span>
    );
  }

  // Full mode: matches ReadinessScoreBar design
  return (
    <div
      data-tour="whiteboard-readiness"
      className={cn(
        'flex items-center gap-2',
        className
      )}
    >
      {/* Label */}
      <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
        Ready
      </span>

      {/* Progress Bar Container */}
      <div className="w-16 h-1.5 rounded-full overflow-hidden bg-highlight">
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
      <span className="text-xs font-mono font-medium text-violet-600">
        {percentage}%
      </span>
    </div>
  );
}

export default FloatingReadinessDisplay;
