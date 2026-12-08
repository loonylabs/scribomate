'use client';

import React from 'react';
import { PipelineProgressBar } from '@/components/shared/PipelineProgressBar';

interface HeroPipelineRowProps {
  /** Localised current-phase label (from `deriveAgentProgress`). */
  phaseLabel: string;
  /** Clamped percent (from `deriveAgentProgress`). */
  percent: number;
  /** "3/12" counter or null (from `deriveAgentProgress`). */
  subProgressText: string | null;
}

/**
 * Presentational progress row for the dashboard hero's "generating" state —
 * one status line ("Abschnitte schreiben · 3/12") plus the shared progress
 * bar. Pure: the hero owns the pipeline subscription and feeds derived
 * primitives in, so completion/refresh logic stays in one place.
 */
export function HeroPipelineRow({ phaseLabel, percent, subProgressText }: HeroPipelineRowProps) {
  return (
    <div className="space-y-2">
      <div
        className="flex items-baseline justify-between gap-2 font-serif italic text-text-muted"
        style={{ fontSize: 13 }}
      >
        <span>{phaseLabel}</span>
        {subProgressText && <span className="tabular-nums not-italic">{subProgressText}</span>}
      </div>
      <PipelineProgressBar percent={percent} gradient="violet-pink" className="h-1.5" />
    </div>
  );
}
