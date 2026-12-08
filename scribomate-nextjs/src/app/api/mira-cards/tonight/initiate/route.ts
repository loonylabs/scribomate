/**
 * POST /api/mira-cards/tonight/initiate
 *
 * Mira Cards Tonight mode: user picked a pitch from the pre-curated pool.
 * Creates/loads the book, performs Lore-Injection (picks one unowned card
 * as Schimmer-Karte based on tag affinity), builds the structured 4-block
 * seed, persists the MiraSeed, then proxies to the Whiteboard pipeline.
 *
 * Request body shape: `MiraSeed { mode: 'tonight', tonight: { pitchId }, ... }`
 * `bookId` is optional: if missing → new book is created.
 */

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  miraSeedSchema,
  pitchesFileSchema,
  type MiraSeed,
  type Pitch,
} from '@/lib/api/schemas/miraCards.schemas';
import pitchesData from '@/lib/data/mira-cards/pitches.json';
import { whiteboardAgentPipelineOrchestrator } from '@/lib/services/jobs/orchestrators/WhiteboardAgentPipelineOrchestrator';
import {
  ageToTargetGroup,
  createMiraBook,
  persistMiraSeedToBookData,
  sectionCountForAgeGroup,
  updateLastKidInfo,
} from '@/lib/services/miraCards/miraSeedDispatch';
import { buildTonightSeed } from '@/lib/services/miraCards/buildSeed';
import { getOwnedCardIds } from '@/lib/services/miraCards/userDeck.service';
import { pickInjectedCard } from '@/lib/services/miraCards/loreInjection.service';
import { applyMiraProfile } from '@/lib/services/agent/profiles/mira.profile';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';

const POOL = pitchesFileSchema.parse(pitchesData).pitches;

function findPitch(id: string): Pitch | undefined {
  return POOL.find((p) => p.id === id);
}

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
    if (seed.mode !== 'tonight' || !seed.tonight) {
      return NextResponse.json(
        { error: `This route requires mode='tonight' with a tonight payload.` },
        { status: 400 },
      );
    }
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: 'Invalid MiraSeed', issues: err.issues }, { status: 400 });
    }
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  const pitch = findPitch(seed.tonight!.pitchId);
  if (!pitch) {
    return NextResponse.json({ error: `Unknown pitchId: ${seed.tonight!.pitchId}` }, { status: 404 });
  }

  // Resolve bookId: use existing or create new
  let bookId = seed.bookId;
  if (!bookId) {
    try {
      bookId = await createMiraBook(user.id, seed.bookLanguage, seed.childAge);
    } catch (err) {
      logger.error('[mira-cards/tonight/initiate] Failed to create book', {
        context: 'miraTonightInitiate',
        error: err instanceof Error ? err.message : String(err),
        metadata: { userId: user.id },
      });
      return NextResponse.json({ error: 'Failed to create book' }, { status: 500 });
    }
  }

  // ── Lore-Injection: pick one unowned shimmer card (may be null) ──────────
  const ownedCardIds = await getOwnedCardIds(supabase, user.id);
  const injection = pickInjectedCard({
    chosenCardIds: [pitch.requires.hero, pitch.requires.setting, pitch.requires.conflict],
    ownedCardIds,
  });
  const injectedCardId = injection.cardId;

  // Persist injectedCardId back into the seed payload so it survives the
  // /persistMiraSeedToBookData → bookData round-trip and is debuggable.
  const enrichedSeed: MiraSeed = {
    ...seed,
    tonight: { ...seed.tonight!, injectedCardId: injectedCardId ?? undefined },
  };

  const derivedPitch = buildTonightSeed({
    seed: enrichedSeed,
    pitch,
    injectedCardId,
  });

  try {
    await persistMiraSeedToBookData(bookId, enrichedSeed, derivedPitch);
  } catch (err) {
    logger.warn('[mira-cards/tonight/initiate] Failed to persist miraSeed; continuing', {
      context: 'miraTonightInitiate',
      error: String(err),
      metadata: { bookId, pitchId: pitch.id },
    });
  }

  logger.info('[mira-cards/tonight/initiate] Lore-Injection result', {
    context: 'miraTonightInitiate',
    metadata: {
      bookId,
      pitchId: pitch.id,
      injectedCardId,
      tier: injection.tier,
      poolSize: injection.poolSize,
    },
  });

  // Save last-kid-info (best-effort, non-fatal)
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
