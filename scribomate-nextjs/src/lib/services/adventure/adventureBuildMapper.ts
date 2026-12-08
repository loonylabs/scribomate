/**
 * Adventure Build Pipeline Mapper (Pattern B)
 *
 * Pure function: turns a `sys_jobs_pipeline` row of kind `adventure-build`
 * into the ViewModel consumed by `AdventureBuildProgress`. Same shape as
 * `whiteboardAgentMapper` so the UI patterns stay symmetrical.
 *
 * Phases (set by AdventureBuildPipelineOrchestrator):
 *   load-context → build-beats → build-cast → build-map → build-items →
 *   build-interactables → build-self → validate → persist → done
 *
 * Legacy 'build-world' + 'build-actions' phases are accepted by the
 * KNOWN_PHASES set as defensive aliases — in-flight pipelines that started
 * before the split should still render a sensible phase label rather than
 * falling back to 'load-context'.
 *
 * `sub_phase` carries the retry-attempt label for the items/interactables/
 * self passes + validate (`attempt-1`, `attempt-2`, `re-roll-1`). The
 * mapper parses that into a 1-based `attemptNumber` for the UI.
 */

import type {
  PipelineChildRow,
  PipelineRow,
} from '@/lib/hooks/jobs/usePipelineJob';

export type AdventureBuildPhase =
  | 'load-context'
  | 'build-beats'
  | 'build-cast'
  | 'build-map'
  | 'build-items'
  | 'build-interactables'
  | 'build-self'
  | 'validate'
  | 'persist'
  | 'done'
  // Legacy aliases — emitted by pre-split pipelines still in flight.
  | 'build-world'
  | 'build-actions';

const KNOWN_PHASES: ReadonlySet<string> = new Set([
  'load-context',
  'build-beats',
  'build-cast',
  'build-map',
  'build-items',
  'build-interactables',
  'build-self',
  'validate',
  'persist',
  'done',
  // Legacy aliases — see above.
  'build-world',
  'build-actions',
]);

export interface AdventureBuildViewModel {
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';
  currentPhase: AdventureBuildPhase;
  /** 1-based attempt number parsed from sub_phase (`attempt-2` → 2). */
  attemptNumber: number;
  progressPercent: number;
}

const STATUS_MAP = {
  pending: 'PENDING',
  running: 'PROCESSING',
  completed: 'COMPLETED',
  failed: 'ERROR',
} as const;

const EMPTY_VIEW_MODEL: AdventureBuildViewModel = {
  status: 'PENDING',
  currentPhase: 'load-context',
  attemptNumber: 1,
  progressPercent: 0,
};

export function adventureBuildMapper(input: {
  pipeline: PipelineRow | null;
  children: PipelineChildRow[];
}): AdventureBuildViewModel {
  const { pipeline } = input;
  if (!pipeline) return EMPTY_VIEW_MODEL;

  const rawPhase = pipeline.current_phase ?? 'load-context';
  const phase = (KNOWN_PHASES.has(rawPhase) ? rawPhase : 'load-context') as AdventureBuildPhase;

  const attemptMatch = pipeline.sub_phase?.match(/^attempt-(\d+)$/);
  const attemptNumber = attemptMatch ? Math.max(1, Number(attemptMatch[1])) : 1;

  return {
    status: STATUS_MAP[pipeline.status as keyof typeof STATUS_MAP] ?? 'PENDING',
    currentPhase: phase,
    attemptNumber,
    progressPercent: pipeline.progress_percent ?? 0,
  };
}
