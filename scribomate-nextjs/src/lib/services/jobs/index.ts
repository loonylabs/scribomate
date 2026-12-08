/**
 * Job Orchestrator Public API (R42 / lj02)
 *
 * Barrel export. Import from here:
 *
 *   import { LLMJobOrchestrator, calculateWorstCaseCredits } from '@/lib/services/jobs';
 */

export { LLMJobOrchestrator } from './LLMJobOrchestrator';
export { PipelineJobOrchestrator } from './PipelineJobOrchestrator';

export { createJobServiceClient } from './serviceClient';

export {
  markJobLLMRunning,
  markJobLLMCompleted,
  markJobLLMFailed,
  markJobPipelineRunning,
  markJobPipelineCompleted,
  markJobPipelineFailed,
  updatePipelinePhase,
} from './jobHelpers';

export { calculateWorstCaseCredits } from './creditReservation';

export { extractBookId } from './extractBookId';

export {
  hashJSON,
  findActiveSimilarLLMJob,
  findActiveSimilarPipelineJob,
  IDEMPOTENCY_WINDOW_SEC,
} from './idempotency';

export { JobBackgroundError, isJobBackgroundError } from './JobBackgroundError';
export { isBackgroundJobSignal, showJobBackgroundToast } from './jobBackgroundToast';

export type {
  SupabaseServiceClient,
  PipelineKind,
  JobInitiateResponse,
  LLMCallResult,
  DomainPersistenceFn,
  LLMJobConfig,
  PipelineJobConfig,
  PipelineExecutionHelpers,
  LLMJobCompletionData,
} from './types';
