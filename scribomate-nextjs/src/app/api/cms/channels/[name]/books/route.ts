/**
 * Public CMS Channel Books API
 *
 * GET /api/cms/channels/[name]/books - List books in channel by locale (public, cached)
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

type RouteContext = { params: Promise<{ name: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { name } = await context.params;
    const { searchParams } = new URL(request.url);
    const locale = searchParams.get('locale') || undefined;

    const adminClient = getAdminClient();
    const channelRepo = new CmsChannelRepository(adminClient);

    // Verify channel exists and is active
    const channel = await channelRepo.loadByName(name);
    if (!channel || !channel.isActive) {
      return errors.notFound('Channel');
    }

    const bookRepo = new CmsChannelBookRepository(adminClient);
    const books = await bookRepo.loadByChannel(channel.id, locale);

    logger.info('[Public CMS Channel Books] Listed books', {
      context: 'api/cms/channels/[name]/books.GET',
      metadata: { channel: name, count: books.length, locale },
    });

    return NextResponse.json(
      { success: true, data: { channel, books } },
      { headers: { 'Cache-Control': CACHE_CONTROL } }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Public CMS Channel Books] Failed', {
      context: 'api/cms/channels/[name]/books.GET',
      error: errorMessage,
    });
    return errors.internal('Failed to fetch channel books');
  }
}
