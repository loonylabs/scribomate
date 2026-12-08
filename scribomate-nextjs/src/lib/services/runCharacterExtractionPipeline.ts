/**
 * Frontend driver for the two-phase character-extraction pipeline.
 *
 * Posts to `/api/ai/illustration/extract-characters/pipeline/initiate`,
 * polls the parent pipeline-row + children, and resolves with the
 * visual-child's `result_data.characters` once the pipeline reaches
 * `completed`. The caller (`useCharacterIllustrations.extractCharacters`)
 * receives the same shape it used to get from the legacy single-call
 * route, which keeps the downstream translate-loop / save-illustration /
 * refetch-entities code unchanged.
 *
 * Polling instead of Realtime is intentional here: the hook this lives in
 * already manages a forest of Realtime channels for image jobs, and the
 * extraction pipeline is short-lived (typically 30-90s). A 1.5s poll on
 * two endpoints is cheap and avoids adding a third subscription pattern.
 *
 * Resume on browser-close is not implemented in this iteration — the
 * pipeline keeps running server-side and the user gets the freshly
 * persisted entities on next mount via `loadBookCharacterDetails`. The
 * R-Item for full Resume-on-mount tracking is intentionally out-of-scope
 * for this story.
 */

import type { IllustrationCharacter } from '@/shared/types/tti.character.types';
import { logger } from '@/lib/logging';
import { InsufficientCreditsError, parseApiErrorBody } from '@/lib/api/parseApiError';

import { apiFetch } from '@/lib/api/apiFetch';
const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 5 * 60_000; // 5 min — extraction worst-case is well under this.

const VISUAL_CHILD_USE_CASE = 'illustration-extract-characters';

export type CharacterExtractionPhase = 'visual' | 'persona' | 'done';

export interface RunCharacterExtractionPipelineParams {
  bookId: string;
  body: Record<string, unknown>;
  /** Called whenever the pipeline transitions into a new phase. */
  onPhaseChange?: (phase: CharacterExtractionPhase) => void;
}

export interface RunCharacterExtractionPipelineResult {
  extractedCharacters: IllustrationCharacter[];
  creditsUsed: number;
}

interface PipelineStatusResponse {
  success: boolean;
  data: {
    id: string;
    status: 'pending' | 'running' | 'completed' | 'failed';
    current_phase?: string | null;
    error_message?: string | null;
    credits_actual?: number | null;
    children?: Array<{
      id: string;
      use_case: string;
      status: 'pending' | 'running' | 'completed' | 'failed';
    }>;
  };
}

interface LLMJobStatusResponse {
  success: boolean;
  data: {
    id: string;
    status: 'pending' | 'running' | 'completed' | 'failed';
    result_data?: { characters?: IllustrationCharacter[] } & Record<string, unknown>;
    credits_actual?: number | null;
  };
}

export async function runCharacterExtractionPipeline(
  params: RunCharacterExtractionPipelineParams,
): Promise<RunCharacterExtractionPipelineResult> {
  const { body, onPhaseChange } = params;

  // 1. Kick off the pipeline.
  const initRes = await apiFetch('/api/ai/illustration/extract-characters/pipeline/initiate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );

  if (!initRes.ok) {
    const body = (await initRes.json().catch(() => null)) as unknown;
    const apiError = parseApiErrorBody(initRes.status, body);
    if (apiError.kind === 'insufficient-credits') {
      throw new InsufficientCreditsError(
        apiError.creditsRequired,
        apiError.creditsRemaining,
      );
    }
    throw new Error(
      `extract-characters pipeline initiate failed (${initRes.status}): ${apiError.message}`,
    );
  }

  const initJson = (await initRes.json()) as { jobId: string };
  const pipelineId = initJson.jobId;

  // 2. Poll for completion.
  const startedAt = Date.now();
  let lastPhase: CharacterExtractionPhase | null = null;
  let visualChildId: string | null = null;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
      throw new Error('Character extraction pipeline timed out');
    }

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));

    const statusRes = await apiFetch(`/api/jobs/pipeline/${pipelineId}/status?include_children=true`,
    );
    if (!statusRes.ok) {
      // 404 mid-poll is unexpected; surface it.
      throw new Error(`pipeline status fetch failed (${statusRes.status})`);
    }
    const statusJson = (await statusRes.json()) as PipelineStatusResponse;
    const data = statusJson.data;

    // Track current phase.
    const phaseRaw = data.current_phase ?? null;
    let phase: CharacterExtractionPhase | null = null;
    if (phaseRaw === 'visual' || phaseRaw === 'persona' || phaseRaw === 'done') {
      phase = phaseRaw;
    }
    if (phase && phase !== lastPhase) {
      lastPhase = phase;
      onPhaseChange?.(phase);
    }

    // Track visual-child id (the one we'll fetch result_data from).
    const visualChild = (data.children ?? []).find(
      (c) => c.use_case === VISUAL_CHILD_USE_CASE,
    );
    if (visualChild) visualChildId = visualChild.id;

    if (data.status === 'failed') {
      throw new Error(data.error_message ?? 'Character extraction pipeline failed');
    }
    if (data.status === 'completed') {
      break;
    }
  }

  if (!visualChildId) {
    throw new Error('Character extraction completed but no visual child was tracked');
  }

  // 3. Fetch the visual-child's result_data — that's the slim overlays.
  const childRes = await apiFetch(`/api/jobs/llm/${visualChildId}/status`);
  if (!childRes.ok) {
    const text = await childRes.text();
    throw new Error(`visual-child status fetch failed (${childRes.status}): ${text}`);
  }
  const childJson = (await childRes.json()) as LLMJobStatusResponse;
  const characters = childJson.data.result_data?.characters ?? [];

  // Total credits = sum of both children's credits_actual. Cheap second
  // fetch on the pipeline status to read both rows.
  const totalRes = await apiFetch(`/api/jobs/pipeline/${pipelineId}/status?include_children=true`,
  );
  let creditsUsed = 0;
  if (totalRes.ok) {
    const totalJson = (await totalRes.json()) as {
      data?: { children?: Array<{ credits_actual?: number | null }> };
    };
    const totalChildren = totalJson.data?.children ?? [];
    creditsUsed = totalChildren.reduce(
      (acc, c) => acc + (c.credits_actual ?? 0),
      0,
    );
  }

  logger.info(
    '[runCharacterExtractionPipeline] completed',
    {
      context: 'runCharacterExtractionPipeline',
      metadata: {
        pipelineId,
        characterCount: characters.length,
        creditsUsed,
      },
    },
  );

  return { extractedCharacters: characters, creditsUsed };
}
