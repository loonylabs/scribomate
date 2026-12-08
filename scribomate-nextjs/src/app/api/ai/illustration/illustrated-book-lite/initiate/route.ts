/**
 * POST /api/ai/illustration/illustrated-book-lite/initiate
 *
 * Initiates the One-Click "Illustriertes Buch (Lite)" pipeline.
 * Thin wrapper over `illustratedBookLitePipelineOrchestrator.handle` —
 * auth + idempotency + worst-case reservation + spawn worker happen inside
 * the orchestrator. Frontend tracks progress via Realtime on the returned
 * pipelineId (see useIllustratedBookLitePipeline + usePipelineJob).
 */

import { NextRequest } from 'next/server';
import { illustratedBookLitePipelineOrchestrator } from '@/lib/services/jobs/orchestrators/IllustratedBookLitePipelineOrchestrator';

// 5 minutes — character extraction + image generation can take longer than
// the default 60s for the request handler portion (worker is async anyway,
// but the initiate phase resolves the schema/preflight quickly).
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  return illustratedBookLitePipelineOrchestrator.handle(request);
}
