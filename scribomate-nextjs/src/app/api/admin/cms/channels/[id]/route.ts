/**
 * Admin CMS Channel Detail API
 *
 * PATCH /api/admin/cms/channels/[id] - Update channel (admin only)
 *
 * @since Story cms01: CMS Foundation
 */

import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';
import { validateBody } from '@/lib/api/validation';
import { updateChannelSchema } from '@/lib/api/schemas/cms.schemas';
import { CmsChannelRepository } from '@/repositories/cms-channel.repository';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const { id } = await context.params;
    const body = await request.json();

    const validation = validateBody(body, updateChannelSchema);
    if (!validation.success) return validation.response;

    const adminClient = getAdminClient();
    const repo = new CmsChannelRepository(adminClient);

    // Verify channel exists
    const existing = await repo.loadById(id);
    if (!existing) {
      return errors.notFound('Channel');
    }

    const channel = await repo.update(id, validation.data);

    logger.info('[Admin CMS Channels] Updated channel', {
      context: 'api/admin/cms/channels/[id].PATCH',
      metadata: { id, name: channel.name },
    });

    return successResponse({ channel });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-cms-channel-update',
      apiPath: 'api/admin/cms/channels/[id].PATCH',
    });
  }
}
