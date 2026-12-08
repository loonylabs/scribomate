/**
 * POST /api/ai/illustration/extract-characters/pipeline/initiate
 *
 * Two-step character-extraction pipeline (Visual → Persona-Pass-2).
 * Replaces the legacy single-call /extract-characters/initiate route.
 *
 * Returns `{ jobId, status: 'pending', estimatedCredits }` immediately.
 * Frontend subscribes via Realtime to:
 *   - `sys_jobs_pipeline.id = <jobId>` (overall pipeline + current phase)
 *   - `sys_jobs_llm.pipeline_id = <jobId>` (per-phase progress)
 */

import type { NextRequest } from 'next/server';
import { characterExtractionPipelineOrchestrator } from '@/lib/services/jobs/orchestrators/CharacterExtractionPipelineOrchestrator';

export async function POST(request: NextRequest) {
  return characterExtractionPipelineOrchestrator.handle(request);
}
