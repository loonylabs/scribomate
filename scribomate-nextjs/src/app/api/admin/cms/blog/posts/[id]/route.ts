/**
 * Admin Blog Post Detail API
 *
 * GET    /api/admin/cms/blog/posts/[id] - Load single post
 * PATCH  /api/admin/cms/blog/posts/[id] - Update post
 * DELETE /api/admin/cms/blog/posts/[id] - Delete post
 *
 * @since Blog CMS
 */

import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';
import { CmsBlogRepository } from '@/repositories/cms-blog.repository';
import { updateBlogPostSchema } from '@/lib/api/schemas/blog.schemas';
import { calculateReadingTime } from '@/lib/cms/reading-time';
import type { UpdateBlogPostInput } from '@/lib/types/cms-blog.types';
import { revalidateBlogPaths } from '../../_revalidate';

const CONTEXT = 'api/admin/cms/blog/posts/[id]';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const { id } = await context.params;
    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);
    const post = await repo.loadById(id);

    if (!post) return errors.notFound('Post');

    return successResponse({ post });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-blog-post-detail',
      apiPath: `${CONTEXT}.GET`,
    });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateBlogPostSchema.safeParse(body);
    if (!parsed.success) {
      return errors.validation('Invalid post data', { issues: parsed.error.issues });
    }

    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);

    const update: UpdateBlogPostInput = { ...parsed.data };
    if (parsed.data.content) {
      update.readingTimeMinutes = calculateReadingTime(parsed.data.content);
    }

    const post = await repo.update(id, update);

    revalidateBlogPaths();

    logger.info('[Admin Blog] Updated post', {
      context: `${CONTEXT}.PATCH`,
      metadata: { id, slug: post.slug },
    });

    return successResponse({ post });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-blog-post-update',
      apiPath: `${CONTEXT}.PATCH`,
    });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const { id } = await context.params;
    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);
    await repo.delete(id);

    revalidateBlogPaths();

    logger.info('[Admin Blog] Deleted post', {
      context: `${CONTEXT}.DELETE`,
      metadata: { id },
    });

    return successResponse({ deleted: true });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-blog-post-delete',
      apiPath: `${CONTEXT}.DELETE`,
    });
  }
}
