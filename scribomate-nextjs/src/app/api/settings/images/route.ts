/**
 * GET /api/settings/images
 *
 * Returns all user's generated images across all books with pagination.
 * Supports filtering by book and export type.
 *
 * Response includes:
 * - images: Array of image metadata with fresh signed URLs
 * - books: Array of books with image counts for filter dropdown
 * - stats: Total images and expiring soon count
 * - pagination: Pagination metadata
 *
 * @since Image Lifecycle Management Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { errors } from '@/lib/api';
import { logger } from '@/lib/logging';
import {
  imageGalleryQuerySchema,
  type GalleryImage,
  type BookSummary,
  type GalleryStats,
  type ImageGalleryResponse,
} from '@/lib/api/schemas/settings.schema';
import { resolveImageFromMetadata } from '@/lib/services/exports/signedUrlHelper';
import {
} from '@/lib/config/exports.config';

/** Image export types for filtering */
const IMAGE_EXPORT_TYPES = ['character-image', 'section-image'] as const;

/**
 * Type for sys_jobs_export row with joined book data
 * Note: Database types may be out of date, so we define what we expect
 */
interface ExportJobWithBook {
  id: string;
  book_id: string;
  export_type: string;
  file_url: string | null;
  created_at: string;
  expires_at: string;
  metadata: { image?: Record<string, unknown> } | null;
  cnt_books: { id: string; title: string } | null;
}

/**
 * GET handler - Fetch user's image gallery
 */
export async function GET(request: NextRequest) {
  try {
    // 1. Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return errors.unauthorized();
    }

    // 2. Parse and validate query parameters
    const { searchParams } = new URL(request.url);
    const queryResult = imageGalleryQuerySchema.safeParse({
      bookId: searchParams.get('bookId') || undefined,
      limit: searchParams.get('limit') || 50,
      offset: searchParams.get('offset') || 0,
      exportType: searchParams.get('exportType') || undefined,
      source: searchParams.get('source') || undefined,
    });

    if (!queryResult.success) {
      const firstIssue = queryResult.error.issues[0];
      return errors.validation(firstIssue?.message || 'Invalid query parameters');
    }

    const { bookId, limit, offset, exportType, source } = queryResult.data;

    // 3. Get admin client for storage operations
    const adminClient = getAdminClient();

    // 4. Build query for images
    let imageQuery = adminClient
      .from('sys_jobs_export')
      .select(`
        id,
        book_id,
        export_type,
        file_url,
        created_at,
        expires_at,
        metadata,
        cnt_books!inner (
          id,
          title
        )
      `)
      .eq('user_id', user.id)
      .in('export_type', exportType ? [exportType] : [...IMAGE_EXPORT_TYPES])
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false });

    // Filter by book if specified
    if (bookId) {
      imageQuery = imageQuery.eq('book_id', bookId);
    }

    // Filter by source — R20. Legacy records without source are treated as 'generated'.
    if (source === 'upload') {
      imageQuery = imageQuery.filter('metadata->image->>source', 'eq', 'upload');
    } else if (source === 'generated') {
      imageQuery = imageQuery.or(
        'metadata->image->>source.eq.generated,metadata->image->>source.is.null'
      );
    }

    // Apply pagination
    imageQuery = imageQuery.range(offset, offset + limit - 1);

    // 5. Execute image query
    const { data: rawImages, error: imagesError } = await imageQuery;
    // Cast to expected type (database types may be out of date)
    const images = rawImages as unknown as ExportJobWithBook[] | null;

    if (imagesError) {
      logger.error('[Image Gallery] Failed to fetch images', {
        context: 'api/settings/images',
        metadata: { error: imagesError.message, userId: user.id },
      });
      throw new Error(`Failed to fetch images: ${imagesError.message}`);
    }

    // 6. Get total count for pagination
    let countQuery = adminClient
      .from('sys_jobs_export')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .in('export_type', exportType ? [exportType] : [...IMAGE_EXPORT_TYPES])
      .eq('status', 'COMPLETED');

    if (bookId) {
      countQuery = countQuery.eq('book_id', bookId);
    }
    if (source === 'upload') {
      countQuery = countQuery.filter('metadata->image->>source', 'eq', 'upload');
    } else if (source === 'generated') {
      countQuery = countQuery.or(
        'metadata->image->>source.eq.generated,metadata->image->>source.is.null'
      );
    }

    const { count: totalCount, error: countError } = await countQuery;

    if (countError) {
      logger.warn('[Image Gallery] Failed to get total count', {
        context: 'api/settings/images',
        metadata: { error: countError.message },
      });
    }

    // 7. Get books with image counts for filter dropdown
    const { data: bookCounts, error: bookCountsError } = await adminClient
      .from('sys_jobs_export')
      .select(`
        book_id,
        cnt_books!inner (
          id,
          title
        )
      `)
      .eq('user_id', user.id)
      .in('export_type', [...IMAGE_EXPORT_TYPES])
      .eq('status', 'COMPLETED');

    if (bookCountsError) {
      logger.warn('[Image Gallery] Failed to get book counts', {
        context: 'api/settings/images',
        metadata: { error: bookCountsError.message },
      });
    }

    // Aggregate book counts
    // Cast to expected type (database types may be out of date)
    type BookCountItem = { book_id: string; cnt_books: { id: string; title: string } | null };
    const typedBookCounts = bookCounts as unknown as BookCountItem[] | null;

    const bookCountMap = new Map<string, { title: string; count: number }>();
    if (typedBookCounts) {
      for (const item of typedBookCounts) {
        const book = item.cnt_books;
        if (book && item.book_id) {
          const existing = bookCountMap.get(item.book_id);
          if (existing) {
            existing.count++;
          } else {
            bookCountMap.set(item.book_id, {
              title: book.title || 'Untitled',
              count: 1,
            });
          }
        }
      }
    }

    const books: BookSummary[] = Array.from(bookCountMap.entries()).map(
      ([id, { title, count }]) => ({
        id,
        title,
        imageCount: count,
      })
    );

    // 8. Get stats (no expiration system — GDS01)
    const expiringCount = 0; // Nothing expires — GDrive files are permanent

    const stats: GalleryStats = {
      totalImages: totalCount ?? images?.length ?? 0,
      expiringWithin30Days: expiringCount ?? 0,
    };

    // 9. Generate fresh signed URLs and format response
    const formattedImages: GalleryImage[] = await Promise.all(
      (images || []).map(async (img) => {
        const book = img.cnt_books;
        const imageMetadata = img.metadata?.image;

        // Resolve provider-agnostic download URL + canonical storage path via
        // the shared helper (Supabase signed URL or GDrive proxy URL).
        const resolved = await resolveImageFromMetadata(
          img.metadata as Record<string, unknown> | null,
          'api/settings/images'
        );
        const signedUrl = resolved?.url ?? '';
        const storagePath = resolved?.storagePath ?? '';

        return {
          id: img.id,
          bookId: img.book_id,
          bookTitle: book?.title || 'Untitled',
          exportType: img.export_type as GalleryImage['exportType'],
          storagePath,
          signedUrl,
          createdAt: img.created_at,
          expiresAt: img.expires_at,
          daysUntilExpiration: null,
          expirationStatus: null,
          metadata: imageMetadata
            ? {
                prompt: imageMetadata.prompt as string | undefined,
                model: imageMetadata.model as string | undefined,
                characterId: imageMetadata.character_id as string | undefined,
                characterName: imageMetadata.character_name as string | undefined,
                sectionId: imageMetadata.section_id as string | undefined,
                momentId: imageMetadata.moment_id as string | undefined,
                momentTitle: imageMetadata.moment_title as string | undefined,
                source: imageMetadata.source as 'upload' | 'generated' | undefined,
              }
            : undefined,
        };
      })
    );

    // 10. Build response
    const response: ImageGalleryResponse = {
      images: formattedImages,
      books,
      stats,
      pagination: {
        limit,
        offset,
        total: totalCount ?? formattedImages.length,
        hasMore: offset + formattedImages.length < (totalCount ?? formattedImages.length),
      },
    };

    logger.info('[Image Gallery] Fetched images', {
      context: 'api/settings/images',
      metadata: {
        userId: user.id,
        imageCount: formattedImages.length,
        bookFilter: bookId || 'all',
      },
    });

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[Image Gallery] Error fetching gallery', {
      context: 'api/settings/images',
      metadata: { error: errorMessage },
    });
    return errors.internal();
  }
}
