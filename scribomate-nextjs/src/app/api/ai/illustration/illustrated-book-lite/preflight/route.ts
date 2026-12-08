/**
 * GET /api/ai/illustration/illustrated-book-lite/preflight?bookId=<uuid>
 *
 * Frontend-facing pre-flight check for the One-Click "Illustriertes Buch
 * (Lite)" flow. Returns flags about existing illustration data on the book
 * so the UI can show a confirm-modal before the destructive overwrite.
 *
 * Auth: standard user-session via requireAuthWithClient — RLS ensures users
 * can only inspect their own books.
 */

import { NextRequest } from 'next/server';
import { requireAuthWithClient } from '@/lib/api';
import { errors, handleAPIError, successResponse } from '@/lib/api/responses';
import { checkBookHasIllustrationData } from '@/lib/services/illustration/checkBookHasIllustrationData';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  try {
    const { supabase } = await requireAuthWithClient();
    const bookId = request.nextUrl.searchParams.get('bookId');

    if (!bookId || !UUID_REGEX.test(bookId)) {
      return errors.validation('Invalid or missing bookId');
    }

    const presence = await checkBookHasIllustrationData(supabase, bookId);
    return successResponse(presence);
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'illustrated-book-lite/preflight',
      apiPath: 'GET /api/ai/illustration/illustrated-book-lite/preflight',
    });
  }
}
