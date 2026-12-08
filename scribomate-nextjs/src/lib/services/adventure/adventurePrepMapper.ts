/**
 * Adventure Prep Pipeline Mapper (Pattern B)
 *
 * Pure function: turns a `sys_jobs_pipeline` row of kind `adventure-prep`
 * into the ViewModel consumed by `AdventurePrepProgress`. Mirrors
 * `adventureBuildMapper` for symmetry.
 *
 * Phases (set by AdventurePrepPipelineOrchestrator):
 *   load-sections → compress → extract → persist → done
 *
 * `compressedCount` is derived from the children of kind
 * `generate-compression` so the UI can show "3/5 Sections vorbereitet"
 * during the parallel compress phase.
 */

import type {
  PipelineChildRow,
  PipelineRow,
} from '@/lib/hooks/jobs/usePipelineJob';

export type AdventurePrepPhase =
  | 'load-sections'
  | 'compress'
  | 'extract'
  | 'persist'
  | 'done';

const KNOWN_PHASES: ReadonlySet<string> = new Set([
  'load-sections',
  'compress',
  'extract',
  'persist',
  'done',
]);

export interface AdventurePrepViewModel {
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';
  currentPhase: AdventurePrepPhase;
  progressPercent: number;
  /** Completed compress children (for "3/5 Sections" indicator). */
  compressedCount: number;
  /** Total compress children that were spawned. */
  totalCompress: number;
}

const STATUS_MAP = {
  pending: 'PENDING',
  running: 'PROCESSING',
  completed: 'COMPLETED',
  failed: 'ERROR',
} as const;

const EMPTY_VIEW_MODEL: AdventurePrepViewModel = {
  status: 'PENDING',
  currentPhase: 'load-sections',
  progressPercent: 0,
  compressedCount: 0,
  totalCompress: 0,
};

export function adventurePrepMapper(input: {
  pipeline: PipelineRow | null;
  children: PipelineChildRow[];
}): AdventurePrepViewModel {
  const { pipeline, children } = input;
  if (!pipeline) return EMPTY_VIEW_MODEL;

  const rawPhase = pipeline.current_phase ?? 'load-sections';
  const phase = (KNOWN_PHASES.has(rawPhase) ? rawPhase : 'load-sections') as AdventurePrepPhase;

  // Count compress children
  const compressChildren = children.filter(
    (c) => c.use_case === 'generate-compression',
  );
  const compressedCount = compressChildren.filter(
    (c) => c.status === 'completed',
  ).length;

  return {
    status: STATUS_MAP[pipeline.status as keyof typeof STATUS_MAP] ?? 'PENDING',
    currentPhase: phase,
    progressPercent: pipeline.progress_percent ?? 0,
    compressedCount,
    totalCompress: compressChildren.length,
  };
}
