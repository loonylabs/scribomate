/**
 * Who may be published to a public channel.
 *
 * A row in `cms_channel_books` is what makes a book publicly readable — the RLS
 * policies on `cnt_books` grant SELECT to `anon` for exactly those books, and
 * `is_featured` puts one on the landing page. Putting a user's book there would
 * use their content to present the service.
 *
 * The rule this module enforces: only books owned by an operator account may go
 * into a public channel. The check is on the
 * **owner's role**, not on "is the caller the owner" — a moderator may curate the
 * channels, but only from operator-owned material.
 *
 * This is a deliberate ceiling, not a limitation to work around. Showing customer
 * books would need their consent, and the hard part of consent is not collecting
 * it but honouring its withdrawal: the public page, the slug, the search index and
 * any channel link on YouTube all have to come back. Until that exists, the answer
 * is no, enforced here rather than remembered.
 *
 * Guarded by tests/api/admin/cms/channel-books-ownership.test.ts.
 */

import type { NextResponse } from 'next/server';
import { errors } from '@/lib/api/responses';
import { logger } from '@/lib/logging';
import type { getAdminClient } from '@/lib/supabase/admin';

type AdminClient = ReturnType<typeof getAdminClient>;

const CONTEXT = 'channel-publishing';

/** Roles that count as an operator account. */
const OPERATOR_ROLES = new Set(['admin', 'moderator']);

/**
 * Returns an error response when `bookId` must not be published, `null` when it may.
 *
 * Fails closed: an unreadable book, a missing owner and an unreadable profile all
 * refuse. A book whose owner was deleted (`user_id = NULL`) can never be consented
 * for by anyone, so it stays out too.
 */
export async function assertPublishableToChannel(
  bookId: string,
  adminClient: AdminClient,
): Promise<NextResponse | null> {
  const { data: book, error: bookError } = await adminClient
    .from('cnt_books')
    .select('id, user_id')
    .eq('id', bookId)
    .single();

  if (bookError || !book) {
    return errors.notFound('Book');
  }

  if (!book.user_id) {
    logger.warn('Refused to publish a book without an owner', {
      context: CONTEXT,
      metadata: { bookId },
    });
    return errors.forbidden(
      'Dieses Buch hat keinen Eigentümer mehr und darf nicht öffentlich gezeigt werden. '
        + 'Nur Bücher eines Betreiber-Kontos dürfen in einen öffentlichen Kanal.',
    );
  }

  const { data: owner, error: ownerError } = await adminClient
    .from('user_profiles')
    .select('role')
    .eq('id', book.user_id)
    .single();

  if (ownerError || !owner || !OPERATOR_ROLES.has(owner.role ?? 'user')) {
    logger.warn('Refused to publish a book owned by a user', {
      context: CONTEXT,
      metadata: { bookId, ownerRole: owner?.role ?? null, readFailed: !!ownerError },
    });
    return errors.forbidden(
      'Nur eigene Bücher dürfen in einen öffentlichen Kanal. Dieses Buch gehört einem '
        + 'Nutzer; nur Bücher eines Betreiber-Kontos dürfen dorthin. '
        + 'Für Kundenbücher bräuchte es eine Einwilligung, die es noch '
        + 'nicht gibt.',
    );
  }

  return null;
}
