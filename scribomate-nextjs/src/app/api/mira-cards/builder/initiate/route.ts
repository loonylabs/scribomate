/**
 * POST /api/mira-cards/builder/initiate
 *
 * Mira Cards Builder mode: user manually picked Hero + Setting + Conflict
 * (+ optional Object + optional Virtue + optional freeform prompt). Server
 * performs Lore-Injection, builds the structured 4-block seed (deterministic,
 * no LLM call), then proxies to Whiteboard.
 *
 * Request body: `MiraSeed { mode: 'builder', builder: { heroId, ... }, ... }`
 * `bookId` is optional: if missing → new book is created.
 */

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { miraSeedSchema, type MiraSeed } from '@/lib/api/schemas/miraCards.schemas';
import cardsData from '@/lib/data/mira-cards/cards.json';
import { whiteboardAgentPipelineOrchestrator } from '@/lib/services/jobs/orchestrators/WhiteboardAgentPipelineOrchestrator';
import {
  ageToTargetGroup,
  createMiraBook,
  persistMiraSeedToBookData,
  sectionCountForAgeGroup,
  updateLastKidInfo,
} from '@/lib/services/miraCards/miraSeedDispatch';
import { buildBuilderSeed } from '@/lib/services/miraCards/buildSeed';
import { getOwnedCardIds } from '@/lib/services/miraCards/userDeck.service';
import { pickInjectedCard } from '@/lib/services/miraCards/loreInjection.service';
import { applyMiraProfile } from '@/lib/services/agent/profiles/mira.profile';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';

interface CardEntry { id: string }

const CARD_INDEX = new Set<string>(
  (cardsData as { cards: CardEntry[] }).cards.map((c) => c.id),
);

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let seed: MiraSeed;
  try {
    const json = await request.json();
    seed = miraSeedSchema.parse(json);
    if (seed.mode !== 'builder' || !seed.builder) {
      return NextResponse.json(
        { error: `This route requires mode='builder' with a builder payload.` },
        { status: 400 },
      );
    }
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: 'Invalid MiraSeed', issues: err.issues }, { status: 400 });
    }
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  // Validate referenced cards exist
  const builder = seed.builder!;
  for (const cardId of [builder.heroId, builder.settingId, builder.conflictId]) {
    if (!CARD_INDEX.has(cardId)) {
      return NextResponse.json({ error: `Unknown cardId: ${cardId}` }, { status: 404 });
    }
  }

  // Resolve bookId: use existing or create new
  let bookId = seed.bookId;
  if (!bookId) {
    try {
      bookId = await createMiraBook(user.id, seed.bookLanguage, seed.childAge);
    } catch (err) {
      logger.error('[mira-cards/builder/initiate] Failed to create book', {
        context: 'miraBuilderInitiate',
        error: err instanceof Error ? err.message : String(err),
        metadata: { userId: user.id },
      });
      return NextResponse.json({ error: 'Failed to create book' }, { status: 500 });
    }
  }

  // ── Lore-Injection: pick one unowned shimmer card (may be null) ──────────
  const chosenIds = [
    builder.heroId,
    builder.settingId,
    builder.conflictId,
    builder.optionalObjectId,
    builder.optionalVirtueId,
  ].filter((id): id is string => !!id);

  const ownedCardIds = await getOwnedCardIds(supabase, user.id);
  const injection = pickInjectedCard({ chosenCardIds: chosenIds, ownedCardIds });
  const injectedCardId = injection.cardId;

  const enrichedSeed: MiraSeed = {
    ...seed,
    builder: { ...seed.builder!, injectedCardId: injectedCardId ?? undefined },
  };

  const derivedPitch = buildBuilderSeed({ seed: enrichedSeed, injectedCardId });

  try {
    await persistMiraSeedToBookData(bookId, enrichedSeed, derivedPitch);
  } catch (err) {
    logger.warn('[mira-cards/builder/initiate] Failed to persist miraSeed; continuing', {
      context: 'miraBuilderInitiate',
      error: String(err),
      metadata: { bookId },
    });
  }

  logger.info('[mira-cards/builder/initiate] Lore-Injection result', {
    context: 'miraBuilderInitiate',
    metadata: {
      bookId,
      injectedCardId,
      tier: injection.tier,
      poolSize: injection.poolSize,
    },
  });

  await updateLastKidInfo(user.id, seed.childName, seed.childAge);

  const targetAgeGroup = ageToTargetGroup(seed.childAge);

  const bookPipelineBody = {
    bookId,
    concept: derivedPitch,
    options: applyMiraProfile({
      profile: 'mira' as const,
      pipelineMode: 'full' as const,
      sectionCount: sectionCountForAgeGroup(targetAgeGroup),
    }),
  };

  const proxiedRequest = new NextRequest(
    new URL('/api/agent/book-pipeline/initiate', request.nextUrl),
    {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(bookPipelineBody),
    },
  );

  const pipelineResponse = await whiteboardAgentPipelineOrchestrator.handle(proxiedRequest);
  if (!pipelineResponse.ok) return pipelineResponse;
  const pipelineBody = (await pipelineResponse.json()) as Record<string, unknown>;
  return NextResponse.json({ ...pipelineBody, bookId }, { status: pipelineResponse.status });
}
