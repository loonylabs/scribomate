/**
 * POST /api/adventure/build/initiate
 *
 * Kicks off the AdventureBuildPipeline (3-pass + validate) for a chosen
 * hook on a finished book. Body: { bookId, hookId, lengthBias }.
 *
 * Gates (synchronous, before pipeline starts):
 *   - not authenticated → 401
 *   - book missing → 404 (also returned when bookId belongs to another user)
 *   - book not owned by caller → 403
 *   - targetAgeGroup not in {7-8, 9-11, 12-13} → 422 'age-gate'
 *
 * Age-gate is enforced server-side here via `deriveAdventureMaturity()`
 * (defense-in-depth — the frontend already hides the build button for
 * ineligible books). ChildrensBook + targetAgeGroup ∈ {2-3, 4-6} are
 * rejected 422; YA / Novel map to '14+' and are accepted.
 *
 * Note: 403 fires BEFORE the 422 age-gate so `targetAgeGroup` cannot leak
 * for foreign books (eliminates the previous enumeration oracle).
 *
 * On success: `{ success: true, jobId, status: 'pending', estimatedCredits }`.
 * Frontend subscribes via Realtime on:
 *   - sys_jobs_pipeline.id = jobId (overall pipeline + phase)
 *   - sys_jobs_llm.pipeline_id = jobId (per-pass progress)
 */

import { NextResponse, type NextRequest } from 'next/server';
import { adventureBuildPipelineOrchestrator } from '@/lib/services/jobs/orchestrators/AdventureBuildPipelineOrchestrator';
import { deriveAdventureMaturity } from '@/lib/services/adventure/maturity';
import { logger } from '@/lib/logging';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import { requireBookAccess } from '@/lib/api/book-access';
import { requireAdmin } from '@/lib/auth/requireAdmin';

export async function POST(request: NextRequest) {
  try {
    // Adventure Mode is admin-only while the feature is stabilising.
    const adminError = await requireAdmin();
    if (adminError) return adminError;

    const { user, supabase } = await requireAuthWithClient();

    // Quick age-gate before delegating to orchestrator. We need to peek at
    // the body — but body is consumed once, so clone the request.
    const clone = request.clone();
    let body: { bookId?: string } = {};
    try {
      body = (await clone.json()) as { bookId?: string };
    } catch {
      // Let orchestrator return its standard 400 for invalid JSON
      return adventureBuildPipelineOrchestrator.handle(request);
    }

    if (body.bookId) {
      // Ownership gate — eliminates the previous IDOR. 403 fires BEFORE the
      // 422 age-gate so the response cannot leak `targetAgeGroup` for foreign
      // books (no more enumeration oracle).
      const access = await requireBookAccess(supabase, user.id, body.bookId);
      if (!access.ok) return access.response;

      const bookData = (access.book.book_data ?? {}) as {
        book?: { targetAgeGroup?: string; bookType?: string };
      };
      const rawAgeGroup = bookData.book?.targetAgeGroup;
      const maturity = deriveAdventureMaturity({
        bookType: bookData.book?.bookType,
        targetAgeGroup: rawAgeGroup,
      });
      if (!maturity) {
        logger.warn('[AdventureBuildInitiate] age-gate rejection', {
          context: 'AdventureBuildInitiate',
          metadata: {
            bookId: body.bookId,
            rawAgeGroup,
            bookType: bookData.book?.bookType,
          },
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
    }

    return adventureBuildPipelineOrchestrator.handle(request);
  } catch (err) {
    return handleAPIError(err, {
      routeName: 'adventure/build/initiate',
      apiPath: '/api/adventure/build/initiate',
    });
  }
}
