// src/components/shared/panels/StepIndicator.tsx
'use client';

import React, { memo } from 'react';

interface StepIndicatorProps {
  stepNumber: number;
  isComplete: boolean;
  isActive?: boolean;
}

/**
 * Numbered step indicator circle
 * - Green filled when complete
 * - Outline only when incomplete
 * - Violet ring when active (current step)
 * - Green with violet ring when complete + active
 * Wrapped with React.memo for performance optimization
 */
function StepIndicatorComponent({ stepNumber, isComplete, isActive = false }: StepIndicatorProps) {
  return (
    <div className="relative inline-flex">
      {/* Violet ring visible when active (complete or incomplete) */}
      {isActive && (
        <div
          className="absolute inset-0 rounded-full border-2 border-violet-500 animate-pulse-ring"
          style={{
            width: 'calc(100% + 8px)',
            height: 'calc(100% + 8px)',
            top: '-4px',
            left: '-4px',
          }}
        />
      )}

      <div
        className={`
          w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold
          transition-all duration-300
          ${isComplete
            ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
            : isActive
              ? 'text-violet-500 bg-violet-500/10 border border-violet-500/30'
              : 'border-border bg-highlight text-text-muted'
          }
        `}
      >
        {stepNumber}
      </div>
    </div>
  );
}

// Wrap with React.memo for performance optimization
export const StepIndicator = memo(StepIndicatorComponent);

export default StepIndicator;
