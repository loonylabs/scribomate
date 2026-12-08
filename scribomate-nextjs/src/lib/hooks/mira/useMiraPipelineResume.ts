'use client';

/**
 * useMiraPipelineResume — recovers an in-flight Mira pipeline on page mount.
 *
 * Thin adapter over the generic `useActivePipelineForBook` (same
 * `kind = 'whiteboard-full'` lookup). Kept as a named export with the
 * `{ resumedPipelineId, hasResolved }` shape because `useStoryReaderData`
 * re-exports it as `useSparkPipelineResume` and the Mira pages consume it.
 */

import { useActivePipelineForBook } from '@/lib/hooks/jobs/useActivePipelineForBook';

export interface UseMiraPipelineResumeResult {
  resumedPipelineId: string | null;
  hasResolved: boolean;
}

export function useMiraPipelineResume(
  bookId: string | null | undefined,
): UseMiraPipelineResumeResult {
  const { activePipelineId, hasResolved } = useActivePipelineForBook(bookId);
  return { resumedPipelineId: activePipelineId, hasResolved };
}
