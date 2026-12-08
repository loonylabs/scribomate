/**
 * GET/PUT /api/books/[bookId]/listening-position
 *
 * Per-user audio-player resume position. Backed by `user_book_positions`
 * (one row per user+book, RLS-scoped to auth.uid()).
 *
 * GET  → returns `{ position: { sectionId, positionSeconds, updatedAt } | null }`.
 *        Null = no row yet (player starts at track 0, position 0).
 *
 * PUT  → upsert `{ sectionId, positionSeconds }`. Throttled by the client
 *        (~10s + flush-on-unmount via navigator.sendBeacon).
 *
 * Auth: requireAuthWithClient — the supabase client carries the user
 * context, so RLS enforces ownership automatically (no manual user_id
 * filter needed; INSERT/UPDATE WITH CHECK clamps user_id to auth.uid()).
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireAuthWithClient } from '@/lib/api/auth';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';
import { requireBookAccess } from '@/lib/api/book-access';

const ROUTE_NAME = 'listening-position';

interface RouteParams {
  params: Promise<{ bookId: string }>;
}

const putBodySchema = z.object({
  sectionId: z.string().uuid().nullable(),
  positionSeconds: z.number().int().min(0).max(86_400),
});

export async function GET(
  _request: NextRequest,
  { params }: RouteParams,
) {
  try {
    const { supabase, user } = await requireAuthWithClient();
    const { bookId } = await params;

    const { data, error } = await supabase
      .from('user_book_positions')
      .select('section_id, position_seconds, updated_at')
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .maybeSingle();

    if (error) {
      return errors.internal('Failed to load listening position');
    }

    return successResponse({
      position: data
        ? {
            sectionId: data.section_id,
            positionSeconds: data.position_seconds,
            updatedAt: data.updated_at,
          }
        : null,
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: ROUTE_NAME,
      apiPath: 'api/books/[bookId]/listening-position.GET',
    });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: RouteParams,
) {
  try {
    const { supabase, user } = await requireAuthWithClient();
    const { bookId } = await params;

    const body = await request.json().catch(() => null);
    const parsed = putBodySchema.safeParse(body);
    if (!parsed.success) {
      return errors.validation('Invalid listening position', {
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
    }

    // Reject upserts for books the user doesn't own. RLS on
    // user_book_positions clamps user_id but the book_id FK only checks
    // existence — without this gate a malicious client could pollute the
    // table with rows pointing at arbitrary bookIds.
    const access = await requireBookAccess(supabase, user.id, bookId);
    if (!access.ok) return access.response;

    const { error: upsertError } = await supabase
      .from('user_book_positions')
      .upsert(
        {
          user_id: user.id,
          book_id: bookId,
          section_id: parsed.data.sectionId,
          position_seconds: parsed.data.positionSeconds,
        },
        { onConflict: 'user_id,book_id' },
      );

    if (upsertError) {
      return errors.internal('Failed to save listening position');
    }

    return successResponse({ saved: true });
  } catch (error) {
    return handleAPIError(error, {
      routeName: ROUTE_NAME,
      apiPath: 'api/books/[bookId]/listening-position.PUT',
    });
  }
}
