/**
 * Illustrated Book (Lite) — Pipeline → ViewModel Mapper
 *
 * Pure function that turns the realtime pipeline state (parent row + LLM
 * children + Export children) into a kind-specific UI ViewModel. Used by
 * `useIllustratedBookLitePipeline` to drive the Detail-View's step list +
 * progress bar (Story-Spark-style UX).
 *
 * Plan-driven step list:
 *   The orchestrator writes `result_summary.plannedSections` (after book
 *   load) and `result_summary.plannedCharacters` (after Pass 2). The mapper
 *   uses those numbers to render the FULL plan as soon as known — pending
 *   steps appear with a stable label so the user sees what's coming, not
 *   just what's already running. Phase 1 has 2 steps that are always
 *   knowable, so they show as pending from t=0.
 */

import type {
  PipelineRow,
  PipelineChildRow,
  PipelineExportChildRow,
} from '@/lib/hooks/jobs/usePipelineJob';

export type LitePhase =
  | 'idle'
  | 'load'
  | 'characters'
  | 'character-images'
  | 'sections'
  | 'done'
  | 'error';

export interface LiteStepView {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  type: 'llm' | 'export';
}

export interface IllustratedBookLiteProgressViewModel {
  currentPhase: LitePhase;
  currentStepLabel: string;
  /** 1-based position of the current step (running, or first pending if idle). */
  currentStepNumber: number;
  /** Total expected steps once the plan is known. Falls back to current
   *  child count while only Phase 1 is in flight. */
  totalSteps: number;
  /** 0..100 — pipeline.progress_percent (set by helpers.updatePhase). */
  generationProgress: number;
  /** Plan-driven step list: pending placeholders + actual children. */
  steps: LiteStepView[];
  /** Failed step identifier when the pipeline is in error state. */
  failedStep: { id: string; error: string } | null;
}

const EMPTY_VM: IllustratedBookLiteProgressViewModel = {
  currentPhase: 'idle',
  currentStepLabel: '',
  currentStepNumber: 0,
  totalSteps: 0,
  generationProgress: 0,
  steps: [],
  failedStep: null,
};

const VISUAL_USE_CASE = 'illustration-extract-characters';
const PERSONA_USE_CASE = 'extract-character-persona-pass2';
const CHAR_PROMPT_USE_CASE = 'illustration-generate-character-prompt';
const MOMENT_USE_CASE = 'illustration-discover-section-moment';
const MOMENT_PROMPT_USE_CASE = 'illustration-generate-moment-prompt';

const CHAR_IMAGE_EXPORT_TYPE = 'character-image-variant';
const SECTION_IMAGE_EXPORT_TYPE = 'section-image';

const LABEL_PASS1 = 'Charaktere extrahieren';
const LABEL_PASS2 = 'Charakter-Persönlichkeiten verfeinern';
const LABEL_CHAR_PROMPT = (i: number) => `Charakter ${i}: Bild-Prompt erstellen`;
const LABEL_CHAR_IMAGE = (i: number) => `Charakter ${i}: Bild generieren`;
const LABEL_SECTION_MOMENT = (i: number) => `Section ${i}: Moment finden`;
const LABEL_SECTION_PROMPT = (i: number) => `Section ${i}: Bild-Prompt erstellen`;
const LABEL_SECTION_IMAGE = (i: number) => `Section ${i}: Bild generieren`;

function llmStatusToStep(s: string): LiteStepView['status'] {
  if (s === 'completed') return 'completed';
  if (s === 'running') return 'running';
  if (s === 'failed') return 'failed';
  return 'pending';
}

function exportStatusToStep(s: string): LiteStepView['status'] {
  if (s === 'COMPLETED') return 'completed';
  if (s === 'PROCESSING') return 'running';
  if (s === 'ERROR') return 'failed';
  return 'pending';
}

function pipelinePhase(pipelineStatus: string | null | undefined, currentPhase: string | null | undefined): LitePhase {
  if (!pipelineStatus) return 'idle';
  if (pipelineStatus === 'failed') return 'error';
  if (pipelineStatus === 'completed') return 'done';
  if (currentPhase === 'load') return 'load';
  if (currentPhase === 'characters') return 'characters';
  if (currentPhase === 'character-images') return 'character-images';
  if (currentPhase === 'sections') return 'sections';
  if (currentPhase === 'done') return 'done';
  return 'idle';
}

/**
 * Pull a child of a given use_case from the LLM list. Used to assign actual
 * child rows to plan slots in chronological order.
 */
function pullLLMChild(
  pool: PipelineChildRow[],
  useCase: string,
): { row: PipelineChildRow | null; remaining: PipelineChildRow[] } {
  const idx = pool.findIndex((c) => c.use_case === useCase);
  if (idx === -1) return { row: null, remaining: pool };
  const row = pool[idx];
  return { row, remaining: pool.filter((_, i) => i !== idx) };
}

function pullExportChild(
  pool: PipelineExportChildRow[],
  exportType: string,
): { row: PipelineExportChildRow | null; remaining: PipelineExportChildRow[] } {
  const idx = pool.findIndex((c) => c.export_type === exportType);
  if (idx === -1) return { row: null, remaining: pool };
  const row = pool[idx];
  return { row, remaining: pool.filter((_, i) => i !== idx) };
}

export function illustratedBookLiteMapper(input: {
  pipeline: PipelineRow | null;
  children: PipelineChildRow[];
  exportChildren: PipelineExportChildRow[];
}): IllustratedBookLiteProgressViewModel {
  const { pipeline, children, exportChildren } = input;

  if (!pipeline) {
    return EMPTY_VM;
  }

  // Read planned counts from result_summary (orchestrator writes them as it
  // discovers them — sections after load, characters after Pass 2).
  const summary = (pipeline.result_summary as { plannedSections?: number; plannedCharacters?: number } | null) ?? null;
  const N = summary?.plannedSections ?? 0;
  const K = summary?.plannedCharacters ?? 0;

  // Sort children by created_at so we assign them to plan slots in spawn-order.
  const sortedLLM = [...children].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const sortedExport = [...exportChildren].sort((a, b) => a.created_at.localeCompare(b.created_at));

  // Mutable pools we draw from as we walk the plan.
  let llmPool = sortedLLM;
  let exportPool = sortedExport;

  const steps: LiteStepView[] = [];

  // Phase 1: 2 fixed LLM steps
  {
    const { row, remaining } = pullLLMChild(llmPool, VISUAL_USE_CASE);
    llmPool = remaining;
    steps.push({
      id: row?.id ?? 'plan-pass1',
      label: LABEL_PASS1,
      status: row ? llmStatusToStep(row.status) : 'pending',
      type: 'llm',
    });
  }
  {
    const { row, remaining } = pullLLMChild(llmPool, PERSONA_USE_CASE);
    llmPool = remaining;
    steps.push({
      id: row?.id ?? 'plan-pass2',
      label: LABEL_PASS2,
      status: row ? llmStatusToStep(row.status) : 'pending',
      type: 'llm',
    });
  }

  // Phase 2: K * 2 (prompt + image) — only render placeholders once K is known.
  for (let i = 0; i < K; i++) {
    {
      const { row, remaining } = pullLLMChild(llmPool, CHAR_PROMPT_USE_CASE);
      llmPool = remaining;
      steps.push({
        id: row?.id ?? `plan-char-prompt-${i + 1}`,
        label: LABEL_CHAR_PROMPT(i + 1),
        status: row ? llmStatusToStep(row.status) : 'pending',
        type: 'llm',
      });
    }
    {
      const { row, remaining } = pullExportChild(exportPool, CHAR_IMAGE_EXPORT_TYPE);
      exportPool = remaining;
      steps.push({
        id: row?.id ?? `plan-char-image-${i + 1}`,
        label: LABEL_CHAR_IMAGE(i + 1),
        status: row ? exportStatusToStep(row.status) : 'pending',
        type: 'export',
      });
    }
  }

  // Phase 3: N * 3 (moment + prompt + image) — N is known immediately after load.
  for (let i = 0; i < N; i++) {
    {
      const { row, remaining } = pullLLMChild(llmPool, MOMENT_USE_CASE);
      llmPool = remaining;
      steps.push({
        id: row?.id ?? `plan-section-moment-${i + 1}`,
        label: LABEL_SECTION_MOMENT(i + 1),
        status: row ? llmStatusToStep(row.status) : 'pending',
        type: 'llm',
      });
    }
    {
      const { row, remaining } = pullLLMChild(llmPool, MOMENT_PROMPT_USE_CASE);
      llmPool = remaining;
      steps.push({
        id: row?.id ?? `plan-section-prompt-${i + 1}`,
        label: LABEL_SECTION_PROMPT(i + 1),
        status: row ? llmStatusToStep(row.status) : 'pending',
        type: 'llm',
      });
    }
    {
      const { row, remaining } = pullExportChild(exportPool, SECTION_IMAGE_EXPORT_TYPE);
      exportPool = remaining;
      steps.push({
        id: row?.id ?? `plan-section-image-${i + 1}`,
        label: LABEL_SECTION_IMAGE(i + 1),
        status: row ? exportStatusToStep(row.status) : 'pending',
        type: 'export',
      });
    }
  }

  // Tail: any leftover children not matched by the plan (defensive — append
  // so they still show up in the UI). Should be empty in normal flow.
  for (const row of llmPool) {
    steps.push({
      id: row.id,
      label: row.use_case,
      status: llmStatusToStep(row.status),
      type: 'llm',
    });
  }
  for (const row of exportPool) {
    steps.push({
      id: row.id,
      label: row.export_type,
      status: exportStatusToStep(row.status),
      type: 'export',
    });
  }

  const completedCount = steps.filter((s) => s.status === 'completed').length;
  const runningStep = steps.find((s) => s.status === 'running');
  const failedStepView = steps.find((s) => s.status === 'failed');

  const runningIndex = runningStep ? steps.findIndex((s) => s.id === runningStep.id) : -1;
  const currentStepNumber = runningIndex >= 0 ? runningIndex + 1 : Math.min(completedCount + 1, steps.length);

  // Progress is derived from the FULL step list (which includes pending
  // placeholders once result_summary.plannedSections + plannedCharacters are
  // known) rather than `pipeline.progress_percent`. The pipeline's percent
  // is updated per-phase + per-iteration with `(i+1)/N` math which jumps to
  // 100% at the START of the last section's iteration — confusing to the
  // user. Step-based progress self-corrects as new placeholders appear and
  // is monotonic.
  const generationProgress = Math.min(
    100,
    Math.round((completedCount / Math.max(steps.length, 1)) * 100),
  );

  const phase = pipelinePhase(pipeline.status, pipeline.current_phase);
  const currentStepLabel = runningStep?.label ?? failedStepView?.label ?? steps[currentStepNumber - 1]?.label ?? '';

  return {
    currentPhase: phase,
    currentStepLabel,
    currentStepNumber,
    totalSteps: steps.length,
    generationProgress,
    steps,
    failedStep: failedStepView
      ? {
          id: failedStepView.id,
          error:
            children.find((c) => c.id === failedStepView.id)?.error_message ??
            exportChildren.find((c) => c.id === failedStepView.id)?.error_message ??
            'Unknown error',
        }
      : null,
  };
}
