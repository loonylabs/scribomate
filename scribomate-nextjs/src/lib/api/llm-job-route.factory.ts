/**
 * LLM Job Route Factory (R42 / lj04)
 *
 * Tiny wrapper around `LLMJobOrchestrator` so route files stay declarative
 * and can be type-checked at the boundary:
 *
 *   // src/app/api/ai/genre/create/initiate/route.ts
 *   export const POST = createLLMJobRoute({
 *     useCase: 'generate-genre',
 *     module: 'Book Creator',
 *     action: 'Genre Create',
 *     endpoint: '/api/ai/genre/create/initiate',
 *     requestSchema: bookCreatorRequestSchema,
 *     executeLLMCall: async (input, jobId, userId) => { ... },
 *     domainPersistence: async (result) => result.data,
 *   });
 *
 * Established as the migration pattern for Stories lj04-lj09 — every
 * `/initiate` route uses this factory.
 */

import type { NextRequest, NextResponse } from 'next/server';
import { LLMJobOrchestrator } from '@/lib/services/jobs/LLMJobOrchestrator';
import type { LLMJobConfig } from '@/lib/services/jobs/types';

export function createLLMJobRoute<TInput, TResult>(
  config: LLMJobConfig<TInput, TResult>
): (request: NextRequest) => Promise<NextResponse> {
  const orchestrator = new LLMJobOrchestrator(config);
  return (request: NextRequest) => orchestrator.handle(request);
}
