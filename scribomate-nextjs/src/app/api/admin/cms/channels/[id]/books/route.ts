/**
 * Admin CMS Channel Books API
 *
 * GET  /api/admin/cms/channels/[id]/books - List books in channel (admin only)
 * POST /api/admin/cms/channels/[id]/books - Add book to channel (admin only)
 *
 * @since Story cms01: CMS Foundation
 */

import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { successResponse, errors, handleAPIError } from '@/lib/api/responses';
import { validateBody } from '@/lib/api/validation';
import { addChannelBookSchema } from '@/lib/api/schemas/cms.schemas';
import { CmsChannelRepository } from '@/repositories/cms-channel.repository';
import { CmsChannelBookRepository } from '@/repositories/cms-channel-book.repository';
import { assertPublishableToChannel } from '@/lib/api/channel-publishing';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const locale = searchParams.get('locale') || undefined;

    const adminClient = getAdminClient();
    const channelRepo = new CmsChannelRepository(adminClient);

    // Verify channel exists
    const channel = await channelRepo.loadById(id);
    if (!channel) {
      return errors.notFound('Channel');
    }

    const bookRepo = new CmsChannelBookRepository(adminClient);
    const books = await bookRepo.loadByChannel(id, locale);

    logger.info('[Admin CMS Channel Books] Listed books', {
      context: 'api/admin/cms/channels/[id]/books.GET',
      metadata: { channelId: id, count: books.length, locale },
    });

    return successResponse({ books });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'admin-cms-channel-books-list',
      apiPath: 'api/admin/cms/channels/[id]/books.GET',
    });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const adminError = await requireAdmin({ allowModerator: true });
  if (adminError) return adminError;

  try {
    const { id: channelId } = await context.params;
    const body = await request.json();

    const validation = validateBody(body, addChannelBookSchema);
    if (!validation.success) return validation.response;

    const adminClient = getAdminClient();
    const channelRepo = new CmsChannelRepository(adminClient);

    // Verify channel exists
    const channel = await channelRepo.loadById(channelId);
    if (!channel) {
      return errors.notFound('Channel');
    }

    // Only operator-owned books may become publicly readable — a channel row is
    // what grants anon SELECT, and terms § 8(5) rules out using user content for
    // our own advertising. Checked before anything is written.
    const publishError = await assertPublishableToChannel(validation.data.bookId, adminClient);
    if (publishError) return publishError;

    const bookRepo = new CmsChannelBookRepository(adminClient);

    // Check slug uniqueness if provided
    if (validation.data.slug) {
      const slugTaken = await bookRepo.isSlugTaken(validation.data.slug);
      if (slugTaken) {
        return errors.conflict('Slug is already taken');
      }
    }

    const channelBook = await bookRepo.create({
      channelId,
      bookId: validation.data.bookId,
      locale: validation.data.locale,
      slug: validation.data.slug,
      seoDescription: validation.data.seoDescription,
      platformLinks: validation.data.platformLinks,
      isFeatured: validation.data.isFeatured,
      displayOrder: validation.data.displayOrder,
    });

    logger.info('[Admin CMS Channel Books] Added book to channel', {
      context: 'api/admin/cms/channels/[id]/books.POST',
      metadata: { channelId, bookId: validation.data.bookId, locale: validation.data.locale },
    });

    return successResponse({ channelBook }, undefined, 201);
  } catch (error) {
    // Handle unique constraint violations
    if (error instanceof Error && error.message.includes('duplicate key')) {
      return errors.conflict('Book is already assigned to this channel with this locale');
    }
    return handleAPIError(error, {
      routeName: 'admin-cms-channel-books-add',
      apiPath: 'api/admin/cms/channels/[id]/books.POST',
    });
  }
}
