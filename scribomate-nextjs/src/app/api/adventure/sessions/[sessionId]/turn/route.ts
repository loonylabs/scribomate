/**
 * POST /api/adventure/sessions/[sessionId]/turn
 *
 * Process one player action against a running adventure session.
 *
 * Flow:
 *   1. Auth + load session + adventure (RLS enforces user_id match)
 *   2. Validate body against playTurnRequestSchema
 *   3. Call turnEngine.processTurn with injected llmCaller (uses
 *      playTurnUseCase) and default RNG
 *   4. Persist newState in user_adventure_sessions.state
 *   5. If engine signals ended='won', flip status='won' + completed_at
 *   6. Return { events, newState }
 *
 * This route is NOT a /initiate (no pre-flight credit reservation):
 * per-turn LLM cost is small (~$0.005), so we let the LLM call happen
 * inline and the user perceives sub-second latency (cached) to ~3-5s
 * (LLM path). Credit deduction happens via the usecase's billing
 * tracking like other inline-LLM routes.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  getSessionById,
  getAdventureById,
  updateSessionState,
  setSessionStatus,
} from '@/repositories/adventure.repository';
import { playTurnRequestSchema } from '@/lib/api/schemas/adventure.schemas';
import { processTurn, type LLMTurnCaller, type LLMTurnContext } from '@/lib/services/adventure/turnEngine';
import { playTurnUseCase } from '@/usecases/ai-usecases/adventure/play-turn.usecase';
import { resolveModelForUseCase } from '@/shared/config/usecase-model-resolver';
import { resolveTemperature } from '@/lib/api/temperature';
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';
import { runStandaloneLLMJob } from '@/lib/services/jobs/jobHelpers';
import { logger } from '@/lib/logging';

const LOG_CTX = 'AdventureTurn';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;

  // 1. Auth
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: 'unauthorized' },
      { status: 401 },
    );
  }

  // 2. Validate body
  const body = await request.json().catch(() => null);
  const parsed = playTurnRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'invalid-body', details: parsed.error.issues },
      { status: 400 },
    );
  }
  const action = parsed.data;

  try {
    // 3. Load session + adventure
    const session = await getSessionById(sessionId, supabase);
    if (!session || session.user_id !== user.id) {
      return NextResponse.json(
        { success: false, error: 'not-found' },
        { status: 404 },
      );
    }
    if (session.status !== 'active') {
      return NextResponse.json(
        { success: false, error: 'session-not-active', status: session.status },
        { status: 409 },
      );
    }

    const adventure = await getAdventureById(session.adventure_id, supabase);
    if (!adventure?.skeleton) {
      return NextResponse.json(
        { success: false, error: 'skeleton-missing' },
        { status: 409 },
      );
    }

    // Resolve book language + targetAgeGroup from the parent book.
    // Language drives LLM response locale; age-group drives narration-style
    // guidance (sentence length, vocabulary, subtext).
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
    // Only forward when it's an eligible value — guidance falls through to
    // GENERIC otherwise (defensive, since adventure should not even have
    // been built for non-eligible age groups).
    const targetAgeGroup =
      bookAgeGroup === '7-8' || bookAgeGroup === '9-11' || bookAgeGroup === '12-13'
        ? (bookAgeGroup as '7-8' | '9-11' | '12-13')
        : undefined;

    // 4. Build the LLM caller. The closure is only invoked by turnEngine
    //    when an actual LLM call is needed (canned LOOK / canned interactable
    //    actions skip this entirely). We wrap each invocation in
    //    runStandaloneLLMJob so every LLM call shows up under /settings/usage
    //    as a sys_jobs_llm row with commit_credits + bill_usage_logs.
    const llmCaller: LLMTurnCaller = async (ctx: LLMTurnContext) => {
      const sc = createJobServiceClient();
      const model = await resolveModelForUseCase('adventure-play-turn', undefined);
      const temperature = await resolveTemperature(sc, model, 'balanced');

      const { result: tracked } = await runStandaloneLLMJob(
        {
          useCase: 'adventure-play-turn',
          module: 'Adventure',
          action: 'Adventure Turn Play',
          endpoint: `/api/adventure/sessions/${sessionId}/turn`,
          bookId: adventure.book_id,
          reservationModel: model,
          executeLLMCall: async () => {
            const r = await playTurnUseCase.execute({
              prompt: { ...ctx, targetAgeGroup },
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
        ctx,
        user.id,
      );

      return {
        narration: tracked.data.narration,
      };
    };

    // 5. Run the engine
    const turnResult = await processTurn(
      session.state,
      adventure.skeleton,
      action,
      { llmCaller },
    );

    // 6. Persist new state
    await updateSessionState(session.id, turnResult.newState, supabase);

    // 7. End-of-game transition
    if (turnResult.ended === 'won') {
      await setSessionStatus(session.id, 'won', supabase);
    }

    return NextResponse.json({
      success: true,
      events: turnResult.events,
      newState: turnResult.newState,
      ended: turnResult.ended,
    });
  } catch (err) {
    logger.error(`[${LOG_CTX}] turn failed`, {
      context: LOG_CTX,
      metadata: { sessionId, err: (err as Error).message },
    });
    return NextResponse.json(
      { success: false, error: 'internal', message: (err as Error).message },
      { status: 500 },
    );
  }
}
