/**
 * Job Schemas (R42 / lj03)
 *
 * Zod schemas for job-related payloads. Used both server-side (LLMJobOrchestrator,
 * status routes) and client-side (useJob Realtime payload validation).
 *
 * Frontend: imports `jobRowSchema` to validate Supabase Realtime UPDATE events
 *           before applying them to component state — protects against
 *           malformed payloads or schema drifts.
 */

import { z } from 'zod';

/** Lifecycle states for sys_jobs_llm + sys_jobs_pipeline. */
export const jobStatusSchema = z.enum(['pending', 'running', 'completed', 'failed']);
export type JobStatus = z.infer<typeof jobStatusSchema>;

/**
 * Permissive schema for any job row (LLM or Pipeline).
 * `passthrough()` allows additional table-specific columns (e.g., `kind`,
 * `current_phase` for pipelines, `model`/`provider` for LLM jobs) to flow
 * through without failing validation.
 */
export const jobRowSchema = z
  .object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    status: jobStatusSchema,
    result_data: z.unknown().nullable().optional(),
    error_message: z.string().nullable().optional(),
    // LLM-job specific (nullable so pipeline rows pass too)
    model: z.string().nullable().optional(),
    provider: z.string().nullable().optional(),
    input_tokens: z.number().nullable().optional(),
    output_tokens: z.number().nullable().optional(),
    cost_dollars: z.number().nullable().optional(),
    credits_actual: z.number().nullable().optional(),
    // Timestamps
    created_at: z.string(),
    updated_at: z.string(),
    started_at: z.string().nullable().optional(),
    completed_at: z.string().nullable().optional(),
  })
  .passthrough();

export type JobRow = z.infer<typeof jobRowSchema>;
