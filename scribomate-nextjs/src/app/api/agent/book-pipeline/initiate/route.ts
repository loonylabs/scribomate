/**
 * POST /api/agent/book-pipeline/initiate
 *
 * Backend-orchestrated Whiteboard Auto-Pilot pipeline.
 *
 * Returns `{ jobId, status: 'pending', estimatedCredits }` immediately;
 * the worker runs as a Pure-Node.js-Promise on the server. Frontend
 * subscribes via Realtime to `sys_jobs_pipeline.id = <jobId>` (overall
 * progress) and `sys_jobs_llm.pipeline_id = <jobId>` (per-call progress).
 */

import type { NextRequest } from 'next/server';
import { whiteboardAgentPipelineOrchestrator } from '@/lib/services/jobs/orchestrators/WhiteboardAgentPipelineOrchestrator';

export async function POST(request: NextRequest) {
  return whiteboardAgentPipelineOrchestrator.handle(request);
}
