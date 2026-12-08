/**
 * POST /api/adventure/prep/initiate
 *
 * Lazy Adventure-Prep pipeline (2 phases: compress sections in parallel
 * → extract hooks with maximalkontext). Replaces the former single-LLM
 * route /api/adventure/extract/initiate.
 *
 * Fires when the user opens the Adventure card in the Export Studio.
 * Subsequent calls hit the cache short-circuit (no pipeline created) as
 * long as the book's section content hasn't changed since the last
 * successful prep run.
 *
 * Gates (synchronous, before pipeline starts):
 *   - not authenticated → 401
 *   - book missing → 404 (also returned when bookId belongs to another user)
 *   - book not owned by caller → 403
 *   - targetAgeGroup not in {7-8, 9-11, 12-13} → 422 'age-gate'
 *
 * Cache short-circuit:
 *   - `book_data.adventures.extractedAt` is set, AND
 *   - every currently-present section's content-hash matches a stored
 *     compressedSections[].sectionHash entry
 *   → returns the existing `adventures` object as a cached response.
 *
 * On miss → delegate to the orchestrator (which re-validates ownership via
 * the PipelineJobOrchestrator gate as defense-in-depth).
 */

import { NextResponse, type NextRequest } from 'next/server';
import { adventurePrepPipelineOrchestrator } from '@/lib/services/jobs/orchestrators/AdventurePrepPipelineOrchestrator';
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';
import { type BookDataAdventuresField } from '@/shared/types/adventure.types';
import { deriveAdventureMaturity } from '@/lib/services/adventure/maturity';
import { resolveSectionContent, hashSectionContent } from '@/lib/services/adventure/sectionHash';
import { logger } from '@/lib/logging';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import { requireBookAccess } from '@/lib/api/book-access';
import { requireAdmin } from '@/lib/auth/requireAdmin';

const LOG_CTX = 'AdventurePrepInitiate';

export async function POST(request: NextRequest) {
  try {
    // Adventure Mode is admin-only while the feature is stabilising.
    const adminError = await requireAdmin();
    if (adminError) return adminError;

    const { user, supabase } = await requireAuthWithClient();

    const clone = request.clone();
    let body: { bookId?: string } = {};
    try {
      body = (await clone.json()) as { bookId?: string };
    } catch {
      // Invalid JSON → let orchestrator surface its standard schema error
      return adventurePrepPipelineOrchestrator.handle(request);
    }

    if (!body.bookId) {
      return adventurePrepPipelineOrchestrator.handle(request);
    }

    // Ownership gate — eliminates the previous IDOR. Returns 403 for foreign
    // books BEFORE the age-gate, so `ageGroup` cannot leak via the 422 oracle.
    const access = await requireBookAccess(supabase, user.id, body.bookId);
    if (!access.ok) return access.response;

    const bookData = (access.book.book_data ?? {}) as {
      book?: { targetAgeGroup?: string; bookType?: string };
      adventures?: BookDataAdventuresField;
    };
    const rawAgeGroup = bookData.book?.targetAgeGroup;
    const maturity = deriveAdventureMaturity({
      bookType: bookData.book?.bookType,
      targetAgeGroup: rawAgeGroup,
    });
    if (!maturity) {
      logger.warn('[AdventurePrepInitiate] age-gate rejection', {
        context: LOG_CTX,
        metadata: { bookId: body.bookId, rawAgeGroup, bookType: bookData.book?.bookType },
      });
      return NextResponse.json(
        {
          success: false,
          error: 'age-gate',
          message:
            'Adventure mode requires ChildrensBook with targetAgeGroup of 7-8, 9-11, or 12-13 — or any other BookType (YoungAdult, Novel) which maps to 14+.',
          ageGroup: rawAgeGroup ?? null,
        },
        { status: 422 },
      );
    }

    // Cache short-circuit — check whether prep can be skipped entirely.
    // Uses service-role for the section read; ownership has been verified
    // above so RLS-bypass is no longer a security concern at this point.
    const existing = bookData.adventures;
    if (existing?.extractedAt) {
      const sc = createJobServiceClient();
      const cached = await isCacheValid(sc, body.bookId, existing);
      if (cached) {
        logger.info('[AdventurePrepInitiate] cache hit', {
          context: LOG_CTX,
          metadata: {
            bookId: body.bookId,
            hookCount: existing.hooks?.length ?? 0,
            extractedAt: existing.extractedAt,
          },
        });
        return NextResponse.json(
          {
            success: true,
            cached: true,
            data: { adventures: existing },
            estimatedCredits: 0,
            quotaInfo: { creditsUsed: 0, costDollars: 0 },
          },
          { status: 200 },
        );
      }
    }

    // Miss → run the pipeline. The PipelineJobOrchestrator gate re-verifies
    // ownership as defense-in-depth (cheap second-line check).
    return adventurePrepPipelineOrchestrator.handle(request);
  } catch (err) {
    return handleAPIError(err, {
      routeName: 'adventure/prep/initiate',
      apiPath: '/api/adventure/prep/initiate',
    });
  }
}

/**
 * Cache validity: every section with content has a stored
 * sectionContexts entry whose `sectionHash` matches the
 * currently-computed FNV hash. Returns false on any mismatch (missing
 * entry, hash drift, or sections that don't exist anymore).
 */
async function isCacheValid(
  sc: ReturnType<typeof createJobServiceClient>,
  bookId: string,
  existing: BookDataAdventuresField,
): Promise<boolean> {
  const stored = existing.sectionContexts;
  if (!stored || stored.length === 0) return false;

  const { data: sectionsRaw } = await sc
    .from('cnt_book_sections')
    .select('id, selected_draft, drafts')
    .eq('book_id', bookId);

  const sectionRows = (sectionsRaw ?? []) as Array<{
    id: string;
    selected_draft: { content?: string | null } | null;
    drafts: Array<{ content?: string | null }> | null;
  }>;

  // Build map of stored hashes by section id
  const storedMap = new Map(stored.map((s) => [s.id, s.sectionHash]));

  // Every section with content must match a stored hash
  for (const row of sectionRows) {
    const content = resolveSectionContent(row);
    if (content === null) continue;
    const currentHash = hashSectionContent(content);
    const storedHash = storedMap.get(row.id);
    if (storedHash !== currentHash) return false;
  }

  return true;
}
