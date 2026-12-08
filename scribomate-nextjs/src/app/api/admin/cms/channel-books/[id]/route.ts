/**
 * Admin CMS Channel Book Detail API
 *
 * PATCH  /api/admin/cms/channel-books/[id] - Update channel-book assignment (admin only)
 * DELETE /api/admin/cms/channel-books/[id] - Remove book from channel (admin only)
 *
 * @since Story cms01: CMS Foundation
 */

import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';
import { validateBody } from '@/lib/api/validation';
import { updateChannelBookSchema } from '@/lib/api/schemas/cms.schemas';
import { CmsChannelBookRepository } from '@/repositories/cms-channel-book.repository';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const { id } = await context.params;
    const body = await request.json();

    const validation = validateBody(body, updateChannelBookSchema);
    if (!validation.success) return validation.response;

    const adminClient = getAdminClient();
    const repo = new CmsChannelBookRepository(adminClient);

    // Check slug uniqueness if changing
    if (validation.data.slug) {
      const slugTaken = await repo.isSlugTaken(validation.data.slug, id);
      if (slugTaken) {
        return errors.conflict('Slug is already taken');
      }
    }

    const channelBook = await repo.update(id, validation.data);

    logger.info('[Admin CMS Channel Books] Updated assignment', {
      context: 'api/admin/cms/channel-books/[id].PATCH',
      metadata: { id },
    });

    return successResponse({ channelBook });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-cms-channel-book-update',
      apiPath: 'api/admin/cms/channel-books/[id].PATCH',
    });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const { id } = await context.params;

    const adminClient = getAdminClient();
    const repo = new CmsChannelBookRepository(adminClient);

    await repo.delete(id);

    logger.info('[Admin CMS Channel Books] Removed assignment', {
      context: 'api/admin/cms/channel-books/[id].DELETE',
      metadata: { id },
    });

    return successResponse({ deleted: true });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-cms-channel-book-delete',
      apiPath: 'api/admin/cms/channel-books/[id].DELETE',
    });
  }
}
