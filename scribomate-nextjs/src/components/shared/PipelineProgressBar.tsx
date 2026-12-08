'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface PipelineProgressBarProps {
  /**
   * 0–100. Pass an already-clamped value (see `deriveAgentProgress`) so the
   * bar never renders empty or prematurely full.
   */
  percent: number;
  /** Gradient preset — Mira overlay uses violet→pink, others cyan→violet. */
  gradient?: 'violet-pink' | 'cyan-violet';
  /** Override the track (e.g. `h-1.5` for a slimmer bar). Default track is `h-2`. */
  className?: string;
}

const GRADIENTS: Record<NonNullable<PipelineProgressBarProps['gradient']>, string> = {
  'violet-pink': 'bg-gradient-to-r from-violet-500 to-pink-500',
  'cyan-violet': 'bg-gradient-to-r from-cyan-500 to-violet-500',
};

/**
 * Shared progress-bar atom for the whiteboard-full pipeline renderers.
 * Replaces the two duplicated bar markups in `MiraPipelineProgress` and
 * (optionally) `PipelineProgressIndicator`.
 */
export function PipelineProgressBar({
  percent,
  gradient = 'cyan-violet',
  className,
}: PipelineProgressBarProps) {
  return (
    <div className={cn('h-2 rounded-full bg-highlight overflow-hidden', className)}>
      <div
        className={cn('h-full transition-all duration-700 ease-out', GRADIENTS[gradient])}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
