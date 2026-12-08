/**
 * Admin Blog Posts API
 *
 * GET  /api/admin/cms/blog/posts - List all posts (drafts + published)
 * POST /api/admin/cms/blog/posts - Create a new post
 *
 * Admin-only. Mirrors the pattern of /api/admin/cms/channels/route.ts.
 *
 * @since Blog CMS
 */

import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';
import { CmsBlogRepository } from '@/repositories/cms-blog.repository';
import { createBlogPostSchema } from '@/lib/api/schemas/blog.schemas';
import { calculateReadingTime } from '@/lib/cms/reading-time';
import { revalidateBlogPaths } from '../_revalidate';

const CONTEXT = 'api/admin/cms/blog/posts';

export async function GET() {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);
    const posts = await repo.loadAll();

    logger.info('[Admin Blog] Listed posts', {
      context: `${CONTEXT}.GET`,
      metadata: { count: posts.length },
    });

    return successResponse({ posts });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-blog-posts-list',
      apiPath: `${CONTEXT}.GET`,
    });
  }
}

export async function POST(request: NextRequest) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const body = await request.json();
    const parsed = createBlogPostSchema.safeParse(body);
    if (!parsed.success) {
      return errors.validation('Invalid post data', { issues: parsed.error.issues });
    }

    const input = parsed.data;
    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);

    const readingTime = calculateReadingTime(input.content);

    const post = await repo.create({
      ...input,
      readingTimeMinutes: readingTime,
    });

    if (post.isPublished) {
      revalidateBlogPaths();
    }

    logger.info('[Admin Blog] Created post', {
      context: `${CONTEXT}.POST`,
      metadata: { id: post.id, slug: post.slug, locale: post.locale },
    });

    return successResponse({ post });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-blog-posts-create',
      apiPath: `${CONTEXT}.POST`,
    });
  }
}
