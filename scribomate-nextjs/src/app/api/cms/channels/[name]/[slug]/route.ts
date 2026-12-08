/**
 * Public CMS Channel Book Detail API
 *
 * GET /api/cms/channels/[name]/[slug] - Get single book detail (public, cached)
 *
 * @since Story cms01: CMS Foundation
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api/responses';
import { CmsChannelRepository } from '@/repositories/cms-channel.repository';
import { CmsChannelBookRepository } from '@/repositories/cms-channel-book.repository';

const CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=600';

type RouteContext = { params: Promise<{ name: string; slug: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { name, slug } = await context.params;

    const adminClient = getAdminClient();
    const channelRepo = new CmsChannelRepository(adminClient);

    // Verify channel exists and is active
    const channel = await channelRepo.loadByName(name);
    if (!channel || !channel.isActive) {
      return errors.notFound('Channel');
    }

    const bookRepo = new CmsChannelBookRepository(adminClient);
    const channelBook = await bookRepo.loadBySlug(slug);

    if (!channelBook || channelBook.channelId !== channel.id) {
      return errors.notFound('Book');
    }

    logger.info('[Public CMS Book Detail] Fetched book', {
      context: 'api/cms/channels/[name]/[slug].GET',
      metadata: { channel: name, slug, bookId: channelBook.bookId },
    });

    return NextResponse.json(
      { success: true, data: { channel, channelBook } },
      { headers: { 'Cache-Control': CACHE_CONTROL } }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Public CMS Book Detail] Failed', {
      context: 'api/cms/channels/[name]/[slug].GET',
      error: errorMessage,
    });
    return errors.internal('Failed to fetch book detail');
  }
}
