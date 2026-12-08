/**
 * POST /api/adventure/sessions/[sessionId]/move
 *
 * Dedicated movement endpoint — separate from /turn because movement is
 * structurally different from verb-interaction:
 *   - First-visit moves trigger a short atmospheric LLM narration
 *   - Re-visits (target already in state.visitedLocations) are code-only,
 *     instant, zero credits
 *
 * Body: `{ targetLocationId: string }`
 *
 * Validation (all hard-fail with 400/409, not LLM-fallback):
 *   - target exists in skeleton
 *   - target is in current location's connectionIds OR already visited
 *   - target.requiredBeatId (if set) ≤ state.currentBeatId
 *
 * On success returns `{ newState, narration?: string }`. Narration only
 * present when this was a first visit.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import {
  getSessionById,
  getAdventureById,
  updateSessionState,
  setSessionStatus,
} from '@/repositories/adventure.repository';
import { playTurnUseCase } from '@/usecases/ai-usecases/adventure/play-turn.usecase';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { resolveTemperature } from '@/lib/api/temperature';
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';
import { runStandaloneLLMJob } from '@/lib/services/jobs/jobHelpers';
import { logger } from '@/lib/logging';
import { maybeAdvanceBeat } from '@/lib/services/adventure/beatProgression';
import {
  computeEffectiveNewBeatId,
  computeNewlyUnlockedLocations,
} from '@/lib/services/adventure/turnEngine';
import type {
  AdventureSessionState,
  TurnEntry,
  TurnEvent,
} from '@/shared/types/adventure.types';

const LOG_CTX = 'AdventureMove';

const requestSchema = z.object({
  targetLocationId: z.string().min(1),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ success: false, error: 'unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'invalid-body', details: parsed.error.issues },
      { status: 400 },
    );
  }
  const { targetLocationId } = parsed.data;

  try {
    const session = await getSessionById(sessionId, supabase);
    if (!session || session.user_id !== user.id) {
      return NextResponse.json({ success: false, error: 'not-found' }, { status: 404 });
    }
    if (session.status !== 'active') {
      return NextResponse.json(
        { success: false, error: 'session-not-active', status: session.status },
        { status: 409 },
      );
    }

    const adventure = await getAdventureById(session.adventure_id, supabase);
    if (!adventure?.skeleton) {
      return NextResponse.json({ success: false, error: 'skeleton-missing' }, { status: 409 });
    }
    const skeleton = adventure.skeleton;

    const state = session.state;
    if (state.currentLocationId === targetLocationId) {
      // No-op
      return NextResponse.json({ success: true, newState: state });
    }

    const target = skeleton.locations.find((l) => l.id === targetLocationId);
    if (!target) {
      return NextResponse.json(
        { success: false, error: 'location-not-found', targetLocationId },
        { status: 404 },
      );
    }

    const current = skeleton.locations.find((l) => l.id === state.currentLocationId);
    const isDirectConnection = !!current?.connectionIds.includes(target.id);
    const visited = state.visitedLocations ?? [state.currentLocationId];
    const isVisitedJump = visited.includes(target.id);

    if (!isDirectConnection && !isVisitedJump) {
      return NextResponse.json(
        {
          success: false,
          error: 'connection-not-allowed',
          message: `No path from ${state.currentLocationId} to ${target.id}`,
        },
        { status: 409 },
      );
    }

    if (target.requiredBeatId && target.requiredBeatId > state.currentBeatId) {
      return NextResponse.json(
        {
          success: false,
          error: 'location-locked',
          requiredBeatId: target.requiredBeatId,
          currentBeatId: state.currentBeatId,
        },
        { status: 409 },
      );
    }

    const isFirstVisit = !visited.includes(target.id);

    // Always update the position + visitedLocations.
    const newVisited = isFirstVisit ? [...visited, target.id] : visited;

    let narration: string | undefined;

    if (isFirstVisit) {
      // First-visit-LLM: short atmospheric transition. Re-uses playTurnUseCase
      // with isFirstVisitMove flag. Events are intentionally dropped — the
      // location-change itself is the only side-effect of this LLM call.
      const sc = createJobServiceClient();
      const model = await resolveModelForUseCase('adventure-play-turn', undefined);
      const temperature = await resolveTemperature(sc, model, 'balanced');

      const { data: bookRow } = await supabase
        .from('cnt_books')
        .select('book_data')
        .eq('id', adventure.book_id)
        .maybeSingle();
      const bookDataMeta = bookRow?.book_data as
        | { book?: { language?: string; targetAgeGroup?: string } }
        | null;
      const bookLang = bookDataMeta?.book?.language === 'en' ? 'en' : 'de';
      const bookAgeGroup = bookDataMeta?.book?.targetAgeGroup;
      const targetAgeGroup =
        bookAgeGroup === '7-8' || bookAgeGroup === '9-11' || bookAgeGroup === '12-13'
          ? (bookAgeGroup as '7-8' | '9-11' | '12-13')
          : undefined;

      try {
        const { result: tracked } = await runStandaloneLLMJob(
          {
            useCase: 'adventure-play-turn',
            module: 'Adventure',
            action: 'Adventure First-Visit Move',
            endpoint: `/api/adventure/sessions/${sessionId}/move`,
            bookId: adventure.book_id,
            reservationModel: model,
            executeLLMCall: async () => {
              const r = await playTurnUseCase.execute({
                prompt: {
                  skeleton,
                  state,
                  action: { verb: 'LOOK', targetId: target.id },
                  rolls: [],
                  currentBeat: skeleton.beats.find((b) => b.id === state.currentBeatId) ?? null,
                  stuckHint: 0,
                  isFirstVisitMove: true,
                  targetAgeGroup,
                },
                model,
                temperature,
                reasoningEffort: 'low',
                bookLanguage: bookLang,
              });
              const ext = r as typeof r & {
                provider?: string;
                reasoningTokens?: number;
                cacheReadTokens?: number;
                costDollars?: number;
              };
              return {
                data: r.parsed,
                model: r.model || model,
                provider: ext.provider ?? 'unknown',
                inputTokens: r.inputTokens ?? 0,
                outputTokens: r.outputTokens ?? 0,
                reasoningTokens: ext.reasoningTokens,
                cacheReadTokens: ext.cacheReadTokens,
                costDollars: ext.costDollars ?? 0,
              };
            },
          },
          { sessionId, targetLocationId },
          user.id,
        );
        narration = tracked.data.narration?.trim() || undefined;
      } catch (err) {
        logger.warn(`[${LOG_CTX}] LLM transition failed, proceeding code-only`, {
          context: LOG_CTX,
          metadata: { sessionId, targetLocationId, err: (err as Error).message },
        });
        // Fall through with no narration — movement still succeeds.
      }
    }

    // Apply the move to a working copy first, then run the shared beat-advance
    // helper. Moves are state-mutations like turns — `maybeAdvanceBeat` is the
    // single source of truth that keeps `currentBeatId` in sync with the
    // beat's `completion` trigger (e.g. `visited-location` HOOK beats).
    //
    // Also: travelling the map IS plan-progress (the player just took an
    // action that mutated state), so the stuck-counter resets to 0 here —
    // mirrors what `planMovedForward` does on the turn path.
    // First-visit-LLM narration is write-through cached into `lookCache` so
    // the next LOOK at this location is a free cache hit (matches the
    // turnEngine's LOOK-cache write-through, eventApplier.ts equivalent).
    const initialBeatId = state.currentBeatId;
    let postMoveState: AdventureSessionState = {
      ...state,
      currentLocationId: target.id,
      visitedLocations: newVisited,
      stuckTurns: 0,
      ...(narration && isFirstVisit
        ? {
            lookCache: {
              ...state.lookCache,
              [target.id]: { de: narration, en: narration },
            },
          }
        : {}),
    };

    const moveEvents: TurnEvent[] = [
      { type: 'locationChange', locationId: target.id },
    ];

    const adv = maybeAdvanceBeat(postMoveState, skeleton);
    if (adv.advanced && adv.completionEvent) {
      moveEvents.push(adv.completionEvent);
      postMoveState = adv.state;
      if (adv.endedEvent) {
        moveEvents.push(adv.endedEvent);
      }
    }

    // "Neuer Weg:"-pill computation — same engine the turn path uses.
    // Effective beat-id covers the canned `beatCompleted` short-circuit
    // (see computeEffectiveNewBeatId docstring).
    const effectiveNewBeatId = computeEffectiveNewBeatId(
      postMoveState.currentBeatId,
      moveEvents,
      skeleton,
    );
    const newlyUnlockedLocations = computeNewlyUnlockedLocations(
      skeleton,
      initialBeatId,
      effectiveNewBeatId,
      postMoveState.currentLocationId,
    );

    // Persist a TurnEntry whenever there's narration (first-visit LLM call) OR
    // a beat actually advanced (so the log captures the side-effect). Plain
    // silent re-visits skip the log entry to keep the turnLog focused.
    const newTurnNumber = state.turnLog.length + 1;
    const needsEntry = !!narration || adv.advanced;
    const newEntry: TurnEntry | null = needsEntry
      ? {
          turnNumber: newTurnNumber,
          beatId: postMoveState.currentBeatId,
          verb: 'LOOK',
          targetId: target.id,
          narrationSnippet: (narration ?? '').slice(0, 4000),
          events: moveEvents,
          timestamp: new Date().toISOString(),
          // First-visit narration belongs to the destination location —
          // the entry persists with the location the player just entered.
          locationId: target.id,
          ...(newlyUnlockedLocations.length ? { newlyUnlockedLocations } : {}),
        }
      : null;

    const newState: AdventureSessionState = {
      ...postMoveState,
      turnLog: newEntry ? [...state.turnLog, newEntry] : state.turnLog,
    };

    await updateSessionState(session.id, newState, supabase);

    if (adv.endedEvent) {
      await setSessionStatus(session.id, 'won', supabase);
    }

    return NextResponse.json({
      success: true,
      newState,
      narration,
    });
  } catch (err) {
    logger.error(`[${LOG_CTX}] move failed`, {
      context: LOG_CTX,
      metadata: { sessionId, err: (err as Error).message },
    });
    return NextResponse.json(
      { success: false, error: 'internal', message: (err as Error).message },
      { status: 500 },
    );
  }
}
