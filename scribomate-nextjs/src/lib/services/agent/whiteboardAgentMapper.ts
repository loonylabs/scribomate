/**
 * Whiteboard Agent Pipeline Mapper (R42-Followup / Pattern B)
 *
 * Pure function: turns a `sys_jobs_pipeline` row + its `sys_jobs_llm`
 * children into the `AgentProgressState` shape consumed by
 * `PipelineProgressIndicator` and `WhiteboardSidepanelContent`.
 *
 * Children are the source of truth for sub-phase progress:
 *   - `whiteboard-chat` children → conversation rounds (1 per round)
 *   - `agent-conversation-reflection` children → reflections between rounds
 *   - `generate-whiteboard-story-concept` children → concept extraction
 *   - `generate-whiteboard-story-section` children → section writing
 *
 * The `current_phase` + `sub_phase` columns on the parent row tell us
 * which sub-step is *currently* expected to be active; the children list
 * tells us how far along it is. Replaces the lost `sys_jobs_export.metadata`
 * granularity that pre-R101 `BookPipelineRunner` used to write.
 */

import type {
  PipelineChildRow,
  PipelineRow,
} from '@/lib/hooks/jobs/usePipelineJob';
import type {
  AgentPhase,
  AgentPhaseResult,
  SubPhaseProgress,
  UseCaseOverride,
} from '@/lib/services/agent/agent.types';
import type { QuotaInfo } from '@/lib/contexts/ToastContext';

const STATUS_MAP = {
  pending: 'PENDING',
  running: 'PROCESSING',
  completed: 'COMPLETED',
  failed: 'ERROR',
} as const;

export interface AgentProgressViewModel {
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';
  currentPhase: AgentPhase;
  subPhase: string | null;
  subPhaseProgress: SubPhaseProgress | null;
  progressPercent: number;
  phaseResults: Partial<Record<AgentPhase, AgentPhaseResult>>;
  warnings: string[];
  bookId?: string;
  startedAt?: string;
  videoUrl?: string;
  quotaInfo?: QuotaInfo;
  /**
   * Raw input_config from the pipeline row. Used by the failed-pipeline
   * retry handler to reconstruct the original `start()` payload (concept,
   * sectionCount, useCaseOverrides, …) without re-querying the DB.
   */
  inputConfig?: PipelineInputConfig | null;
}

/**
 * Default ViewModel returned when the parent row hasn't loaded yet
 * (e.g., the brief window between attaching the channel and the
 * Subscribe-First initial fetch resolving).
 */
const EMPTY_VIEW_MODEL: AgentProgressViewModel = {
  status: 'PENDING',
  currentPhase: 'init',
  subPhase: null,
  subPhaseProgress: null,
  progressPercent: 0,
  phaseResults: {},
  warnings: [],
};

/**
 * Subset of the pipeline `input_config` JSONB that the mapper reads.
 * Exported so the UI can type-check fields it pulls off `progress.inputConfig`
 * for retry payloads (without redefining the shape).
 *
 * Mirrors the same field shapes as `bookPipelineRequestSchema` so the retry
 * handler can spread `inputConfig.options` directly into `bookPipeline.start()`.
 */
export interface PipelineInputConfig {
  bookId?: string;
  concept?: string;
  options?: {
    pipelineMode?: 'full' | 'dialog-only' | 'story-only' | 'sections-only';
    conversationRounds?: number;
    sectionCount?: number;
    targetReadinessScore?: number;
    sectionDensity?: 'nano' | 'micro' | 'minimal' | 'compact' | 'standard' | 'detailed' | 'rich';
    dialogDensity?: number;
    contentModel?: string;
    useCaseOverrides?: Record<string, UseCaseOverride>;
  };
}

/**
 * Mapper for the Whiteboard-Auto-Pilot pipeline (`kind: 'whiteboard-full'`).
 *
 * Returns `EMPTY_VIEW_MODEL` when no pipeline row is loaded yet — callers
 * see a stable shape and can render a "starting…" state.
 */
export const whiteboardAgentMapper = ({
  pipeline,
  children,
}: {
  pipeline: PipelineRow | null;
  children: PipelineChildRow[];
}): AgentProgressViewModel => {
  if (!pipeline) return EMPTY_VIEW_MODEL;

  const cfg = (pipeline.input_config as PipelineInputConfig | null) ?? {};
  const expectedRounds = cfg.options?.conversationRounds ?? 4;
  const expectedSections = cfg.options?.sectionCount ?? 5;

  const phase = (pipeline.current_phase ?? 'init') as AgentPhase;
  const subPhase = pipeline.sub_phase ?? null;

  // Children-derived counters
  const conversationRoundsCompleted = children.filter(
    (c) => c.use_case === 'whiteboard-chat' && c.status === 'completed',
  ).length;
  const conversationRoundActive = children.some(
    (c) =>
      c.use_case === 'whiteboard-chat' &&
      (c.status === 'pending' || c.status === 'running'),
  );

  const sectionsCompleted = children.filter(
    (c) =>
      c.use_case === 'generate-whiteboard-story-section' &&
      c.status === 'completed',
  ).length;
  const sectionActive = children.some(
    (c) =>
      c.use_case === 'generate-whiteboard-story-section' &&
      (c.status === 'pending' || c.status === 'running'),
  );

  // Sub-phase progress: only meaningful inside the matching phase
  let subPhaseProgress: SubPhaseProgress | null = null;
  if (phase === 'story' && subPhase === 'conversation') {
    // While a round is running, count it as the current one. Otherwise we
    // show how many have finished. Cap at the expected total so the
    // counter never overshoots.
    const current = Math.min(
      conversationRoundsCompleted + (conversationRoundActive ? 1 : 0),
      expectedRounds,
    );
    subPhaseProgress = { current, total: expectedRounds };
  } else if (phase === 'section-writing') {
    const current = Math.min(
      sectionsCompleted + (sectionActive ? 1 : 0),
      expectedSections,
    );
    subPhaseProgress = { current, total: expectedSections };
  }

  // Phase results: derive "this phase is done" from current_phase ordering.
  // We don't have per-phase output payloads here (those used to live in
  // `sys_jobs_export.metadata` pre-R101) — only status, which is what the
  // UI checks for active/done/pending. Duration / output stay empty unless
  // a future enhancement persists them on the children.
  const phaseResults: Partial<Record<AgentPhase, AgentPhaseResult>> = {};
  const ordering: AgentPhase[] = ['init', 'story', 'section-writing', 'done'];
  const currentIdx = ordering.indexOf(phase);
  for (let i = 0; i < ordering.length; i++) {
    if (i < currentIdx || (phase === 'done' && i <= currentIdx)) {
      phaseResults[ordering[i]] = {
        phase: ordering[i],
        status: 'success',
        durationMs: 0,
      };
    }
  }
  if (pipeline.status === 'failed') {
    phaseResults[phase] = {
      phase,
      status: 'error',
      durationMs: 0,
      error: pipeline.error_message ?? undefined,
    };
  }

  return {
    status: STATUS_MAP[pipeline.status],
    currentPhase: phase,
    subPhase,
    subPhaseProgress,
    progressPercent: pipeline.progress_percent ?? 0,
    phaseResults,
    warnings: [],
    bookId: pipeline.book_id ?? undefined,
    startedAt: pipeline.started_at ?? undefined,
    inputConfig: cfg as PipelineInputConfig,
  };
};
