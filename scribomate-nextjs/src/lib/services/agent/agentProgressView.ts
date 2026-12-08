/**
 * deriveAgentProgress — single source of truth for turning an
 * `AgentProgressViewModel` into display-ready primitives (phase label,
 * clamped percent, sub-progress counter text).
 *
 * Shared by the renderers of the `whiteboard-full` pipeline so the label
 * table and percent-clamp don't drift across copies:
 *   - `MiraPipelineProgress` (full-screen overlay)
 *   - `HeroPipelineRow` (dashboard hero)
 *
 * The derivation LOGIC (percent clamp, sub-progress format, label lookup) is
 * the single source of truth. The label TEXT may legitimately differ per
 * context — Whiteboard's author-facing sidepanel reads neutral terms, Mira's
 * parent-facing overlay reads warmer ones — so callers can pass their own
 * i18n key prefix. Default is `whiteboard.pipeline.phaseNames`; Mira passes
 * `miraCards.pipeline.phaseNames` (replacing its previously hardcoded table).
 */

import type { TFunction } from 'i18next';
import type { AgentProgressViewModel } from '@/lib/services/agent/whiteboardAgentMapper';

export interface AgentProgressDisplay {
  /** Localised label for the current phase. */
  phaseLabel: string;
  /** Percent clamped to [2, 99] — bar never looks empty or prematurely full. */
  percent: number;
  /** "3/12" when a sub-phase counter is active, else null. */
  subProgressText: string | null;
}

export function deriveAgentProgress(
  view: AgentProgressViewModel,
  t: TFunction,
  phaseLabelPrefix: string = 'whiteboard.pipeline.phaseNames',
): AgentProgressDisplay {
  const phaseLabel = t(`${phaseLabelPrefix}.${view.currentPhase}`, view.currentPhase);
  const percent = Math.min(99, Math.max(2, view.progressPercent));
  const subProgressText = view.subPhaseProgress
    ? `${view.subPhaseProgress.current}/${view.subPhaseProgress.total}`
    : null;

  return { phaseLabel, percent, subProgressText };
}
