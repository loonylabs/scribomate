/**
 * Public Blog Posts API
 *
 * GET /api/cms/blog/posts?locale=de&limit=20 - List published posts
 *
 * Cached via Cache-Control. Mirrors /api/cms/channels/route.ts.
 *
 * @since Blog CMS
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api/responses';
import { CmsBlogRepository } from '@/repositories/cms-blog.repository';
import { publicBlogQuerySchema } from '@/lib/api/schemas/blog.schemas';

const CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=600';
const CONTEXT = 'api/cms/blog/posts';

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const queryRaw = {
      locale: url.searchParams.get('locale') ?? undefined,
      limit: url.searchParams.get('limit') ?? undefined,
    };
    const parsed = publicBlogQuerySchema.safeParse(queryRaw);
    if (!parsed.success) {
      return errors.validation('Invalid query', { issues: parsed.error.issues });
    }
    const { locale = 'de', limit } = parsed.data;

    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);
    const posts = await repo.loadPublished(locale, limit);

    logger.info('[Public Blog] Listed posts', {
      context: `${CONTEXT}.GET`,
      metadata: { locale, count: posts.length },
    });

    return NextResponse.json(
      { success: true, data: { posts } },
      { headers: { 'Cache-Control': CACHE_CONTROL } },
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Public Blog] Failed', {
      context: `${CONTEXT}.GET`,
      error: errorMessage,
    });
    return errors.internal('Failed to fetch blog posts');
  }
}
