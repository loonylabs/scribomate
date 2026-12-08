/**
 * Book Access Helper — single source of truth for book-ownership checks.
 *
 * Returns either a successful `BookAccessRow` (with `book_data` for downstream
 * consumption so callers don't double-query) or a pre-formatted `NextResponse`
 * with the appropriate 403 / 404 error.
 *
 * ## When to use
 *
 * Any API route handler (`src/app/api/**`) that reads a book and operates
 * under owner-only semantics. Works with both user-scoped and service-role
 * Supabase clients — the explicit `row.user_id === userId` check makes the
 * RLS state of the client irrelevant.
 *
 * ## When NOT to use
 *
 * - Worker code where `userId` is already trusted and the existing pattern
 *   `serviceClient.from('cnt_books').select(...).eq('id', bookId).eq('user_id', userId)`
 *   is preferred. See `src/app/api/ai/seo/book/generate/initiate/route.ts:53-62`.
 * - Read-only public routes that intentionally allow `is_public=true` access.
 *   This helper rejects non-owners even for public books.
 *
 * ## Why a helper instead of inline?
 *
 * Pre-existing inline checks at
 * `src/app/api/books/[bookId]/characters/route.ts:26-37`,
 * `src/app/api/voice-config/world/[id]/route.ts:34-45`, etc.
 * are identical 12-line repeats. The helper makes the convention obvious +
 * testable + automatically applied via the orchestrator gates
 * (`PipelineJobOrchestrator` + `LLMJobOrchestrator`).
 *
 * ## RLS context
 *
 * `cnt_books_select` policy
 * (`supabase/migrations/20260115200200_consolidate_permissive_policies.sql:31-36`)
 * allows authenticated users to SELECT own books OR `is_public=true` books.
 * Therefore RLS alone is insufficient — the explicit `user_id`-check below is
 * mandatory regardless of which client is passed in.
 */

import type { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/lib/supabase/database.types';
import { errors } from './responses';

export type BookAccessRow = {
  id: string;
  user_id: string;
  book_data: Json;
};

export type BookAccessResult =
  | { ok: true; book: BookAccessRow }
  | { ok: false; response: NextResponse };

/**
 * Loads a book row, verifying that the caller owns it.
 *
 * Returns a discriminated union — caller's contract is:
 * ```typescript
 * const access = await requireBookAccess(supabase, user.id, bookId);
 * if (!access.ok) return access.response;
 * // access.book is now safe to read
 * ```
 *
 * @param client     Supabase client (user-scoped or service-role — both work)
 * @param userId     The caller's user id (from `requireAuthWithClient()` or
 *                   from a trusted worker context)
 * @param bookId     The book id from request input (untrusted)
 */
export async function requireBookAccess(
  client: SupabaseClient<Database>,
  userId: string,
  bookId: string,
): Promise<BookAccessResult> {
  const { data, error } = await client
    .from('cnt_books')
    .select('id, user_id, book_data')
    .eq('id', bookId)
    .maybeSingle();

  if (error || !data) {
    // DB error OR row missing → 404. We deliberately do not surface DB
    // internals (`error.message`) to avoid leaking schema details.
    return { ok: false, response: errors.notFound('Book') };
  }

  if (data.user_id !== userId) {
    return { ok: false, response: errors.forbidden('Book access denied') };
  }

  return {
    ok: true,
    book: {
      id: data.id,
      user_id: data.user_id,
      book_data: data.book_data as Json,
    },
  };
}
