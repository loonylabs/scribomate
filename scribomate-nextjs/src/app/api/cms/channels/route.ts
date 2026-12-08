/**
 * Public CMS Channels API
 *
 * GET /api/cms/channels - List active channels (public, cached)
 *
 * @since Story cms01: CMS Foundation
 */

import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api/responses';
import { CmsChannelRepository } from '@/repositories/cms-channel.repository';

const CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=600';

export async function GET() {
  try {
    const adminClient = getAdminClient();
    const repo = new CmsChannelRepository(adminClient);
    const channels = await repo.loadActive();

    logger.info('[Public CMS Channels] Listed active channels', {
      context: 'api/cms/channels.GET',
      metadata: { count: channels.length },
    });

    return NextResponse.json(
      { success: true, data: { channels } },
      { headers: { 'Cache-Control': CACHE_CONTROL } }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Public CMS Channels] Failed', {
      context: 'api/cms/channels.GET',
      error: errorMessage,
    });
    return errors.internal('Failed to fetch channels');
  }
}
