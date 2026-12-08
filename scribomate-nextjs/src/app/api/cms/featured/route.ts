/**
 * Public CMS Featured Content API
 *
 * GET /api/cms/featured - Featured books + active channels in one call (public, cached)
 *
 * Used by the landing page FeaturedChannelContent section.
 */

import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api/responses';
import { CmsChannelRepository } from '@/repositories/cms-channel.repository';
import { CmsChannelBookRepository } from '@/repositories/cms-channel-book.repository';

const CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=600';

export async function GET() {
  try {
    const adminClient = getAdminClient();
    const channelRepo = new CmsChannelRepository(adminClient);
    const bookRepo = new CmsChannelBookRepository(adminClient);

    const [featuredBooks, channels] = await Promise.all([
      bookRepo.loadFeaturedWithChannel(),
      channelRepo.loadActive(),
    ]);

    logger.info('[Public CMS Featured] Loaded featured content', {
      context: 'api/cms/featured.GET',
      metadata: { featuredCount: featuredBooks.length, channelCount: channels.length },
    });

    return NextResponse.json(
      { success: true, data: { featuredBooks, channels } },
      { headers: { 'Cache-Control': CACHE_CONTROL } }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Public CMS Featured] Failed', {
      context: 'api/cms/featured.GET',
      error: errorMessage,
    });
    return errors.internal('Failed to fetch featured content');
  }
}
