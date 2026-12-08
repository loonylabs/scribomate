/**
 * Shared Pipeline Job Helpers
 *
 * After the R42-Closure-Sweep (R101-Delete) only the Whiteboard-Auto-Pilot
 * survives, running entirely on `sys_jobs_pipeline` via
 * `WhiteboardAgentPipelineOrchestrator`.
 *
 * After the R42-Followup / Pattern B migration, sub-phase progress
 * (conversation rounds, section counts) is derived from the
 * `sys_jobs_llm` children by `whiteboardAgentMapper` on the frontend. The
 * `current` / `total` counter that used to be passed in here is therefore
 * obsolete — `updateAgentSubPhase` now only writes the bare phase /
 * sub-phase / progress-percent to the parent row.
 *
 * @since Pipeline Split v1.0
 * @modified R42-Followup / Pattern B — `_progress` parameter dropped.
 */

/**
 * Drive the parent `sys_jobs_pipeline` row's progress fields forward.
 * `pipelineHelpers` is always present after the R42-Closure-Sweep — phase
 * handlers always run inside the pipeline orchestrator.
 */
export async function updateAgentSubPhase(
  state: { jobId: string; pipelineHelpers?: { updatePhase: (phase: string, subPhase?: string, progressPercent?: number) => Promise<void> } },
  phase: string,
  subPhase: string,
  progressPercent?: number,
): Promise<void> {
  if (!state.pipelineHelpers) {
    throw new Error(
      'updateAgentSubPhase: state.pipelineHelpers is required. ' +
      'Phase handlers must run under WhiteboardAgentPipelineOrchestrator.',
    );
  }
  await state.pipelineHelpers.updatePhase(phase, subPhase, progressPercent);
}
