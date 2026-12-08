/**
 * Job Hooks Public API (R42 / lj03)
 *
 * Barrel export for the generic job-status hooks.
 *
 *   import { useJob, type JobStatus } from '@/lib/hooks/jobs';
 */

export { useJob } from './useJob';
export type {
  UseJobOptions,
  UseJobReturn,
  JobTable,
  JobStatus,
} from './useJob';

export { useJobPipeline } from './useJobPipeline';
export type { JobPipelineHookResult } from './useJobPipeline';
