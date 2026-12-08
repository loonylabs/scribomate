/**
 * Admin CMS Channels API
 *
 * GET /api/admin/cms/channels - List all channels (admin only)
 *
 * @since Story cms01: CMS Foundation
 */

import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';
import { CmsChannelRepository } from '@/repositories/cms-channel.repository';

export async function GET() {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const adminClient = getAdminClient();
    const repo = new CmsChannelRepository(adminClient);
    const channels = await repo.loadAll();

    logger.info('[Admin CMS Channels] Listed channels', {
      context: 'api/admin/cms/channels.GET',
      metadata: { count: channels.length },
    });

    return successResponse({ channels });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-cms-channels',
      apiPath: 'api/admin/cms/channels.GET',
    });
  }
}
