/**
 * GET /api/images/history
 *
 * Returns all previously generated images for a specific entity (character or moment).
 * Used by the Image Swap feature to show alternative images the user can select from.
 *
 * Query params:
 * - bookId: UUID of the book
 * - entityType: 'character' | 'moment'
 * - entityId: The character ID or moment ID
 *
 * Response includes:
 * - images: Array of historical images with fresh signed URLs
 * - entityId: The requested entity ID
 * - entityType: The requested entity type
 *
 * @since Image Swap Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminClient } from '@/lib/supabase/admin';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { logger } from '@/lib/logging';
import { uuidSchema } from '@/lib/api/schemas/common.schema';
import { resolveImageFromMetadata } from '@/lib/services/exports/signedUrlHelper';
import type { HistoryImage } from '@/lib/services/exports/imageHistory.types';

// =============================================================================
// Request Validation
// =============================================================================

const imageHistoryQuerySchema = z.object({
  bookId: uuidSchema,
  entityType: z.enum(['character', 'moment']),
  entityId: z.string().min(1),
});

// =============================================================================
// Response Types
// =============================================================================

interface ImageHistoryResponse {
  images: HistoryImage[];
  entityId: string;
  entityType: 'character' | 'moment';
}

// =============================================================================
// API Handler
// =============================================================================

export async function GET(request: NextRequest) {
  try {
    // 1. Authenticate user (throws AuthenticationError if not authenticated)
    const { user, supabase } = await requireAuthWithClient();

    // 2. Parse and validate query parameters
    const { searchParams } = new URL(request.url);
    const queryResult = imageHistoryQuerySchema.safeParse({
      bookId: searchParams.get('bookId'),
      entityType: searchParams.get('entityType'),
      entityId: searchParams.get('entityId'),
    });

    if (!queryResult.success) {
      const firstIssue = queryResult.error.issues[0];
      return errors.validation(firstIssue?.message || 'Invalid query parameters');
    }

    const { bookId, entityType, entityId } = queryResult.data;

    // 3. Map entityType to export_type(s)
    // Include both base and variant export types for each entity
    const exportTypes = entityType === 'character'
      ? ['character-image', 'character-image-variant']
      : ['section-image', 'section-image-variant', 'section-image-masking'];

    // 4. Get admin client for storage operations
    const adminClient = getAdminClient();

    // 5. Determine the metadata key based on entity type
    // Characters: metadata->'image'->>'character_id'
    // Moments: metadata->'image'->>'moment_id'
    const metadataKey = entityType === 'character' ? 'character_id' : 'moment_id';

    // 6. Query completed export jobs for this entity
    // We need to filter by metadata.image.character_id or metadata.image.moment_id
    const { data: jobs, error: jobsError } = await adminClient
      .from('sys_jobs_export')
      .select(`
        id,
        file_url,
        created_at,
        metadata
      `)
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .in('export_type', exportTypes)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false });

    if (jobsError) {
      logger.error('[Image History] Failed to fetch jobs', {
        context: 'api/images/history',
        metadata: { error: jobsError.message, userId: user.id, bookId },
      });
      throw new Error(`Failed to fetch image history: ${jobsError.message}`);
    }

    // 7. Filter jobs by entity ID in metadata
    interface JobWithMetadata {
      id: string;
      file_url: string | null;
      created_at: string;
      metadata: { image?: Record<string, unknown> } | null;
    }

    const typedJobs = jobs as unknown as JobWithMetadata[] | null;
    const filteredJobs = (typedJobs || []).filter((job) => {
      if (!job.metadata) return false;
      // Skip soft-deleted images
      if ((job.metadata as Record<string, unknown>).deleted) return false;
      const imageMetadata = job.metadata.image;
      if (!imageMetadata) return false;

      return imageMetadata[metadataKey] === entityId;
    });

    // 8. Get current image from book_data to mark isCurrent
    const { data: bookData, error: bookError } = await supabase
      .from('cnt_books')
      .select('book_data')
      .eq('id', bookId)
      .single();

    if (bookError) {
      logger.warn('[Image History] Failed to fetch book data', {
        context: 'api/images/history',
        metadata: { error: bookError.message, bookId },
      });
    }

    // Extract current image path
    let currentStoragePath: string | null = null;
    if (bookData?.book_data) {
      const illustration = (bookData.book_data as Record<string, unknown>).illustration as
        | Record<string, unknown>
        | undefined;

      if (entityType === 'character') {
        // Characters are in illustration.characters[]
        const characters = illustration?.characters as Array<{
          id: string;
          image?: { storagePath?: string };
        }> | undefined;
        const character = characters?.find((c) => c.id === entityId);
        currentStoragePath = character?.image?.storagePath || null;
      } else {
        // Moments are in illustration.sections[sectionId].moments[]
        // We need to search through all sections
        const sections = illustration?.sections as Record<
          string,
          { moments?: Array<{ id: string; image?: { storagePath?: string } }> }
        > | undefined;

        if (sections) {
          for (const sectionData of Object.values(sections)) {
            const moment = sectionData.moments?.find((m) => m.id === entityId);
            if (moment?.image?.storagePath) {
              currentStoragePath = moment.image.storagePath;
              break;
            }
          }
        }
      }
    }

    // 9. Generate provider-agnostic download URLs and format response
    const images: HistoryImage[] = await Promise.all(
      filteredJobs.map(async (job) => {
        const imageMetadata = job.metadata?.image as Record<string, unknown> | undefined;
        const resolved = await resolveImageFromMetadata(
          job.metadata as Record<string, unknown> | null,
          'api/images/history'
        );
        const signedUrl = resolved?.url ?? '';
        const storagePath = resolved?.storagePath ?? '';

        return {
          id: job.id,
          signedUrl,
          storagePath,
          prompt: imageMetadata?.prompt as string | undefined,
          model: imageMetadata?.model as string | undefined,
          createdAt: job.created_at,
          isCurrent: storagePath === currentStoragePath,
          variantOf: imageMetadata?.variant_of as string | undefined,
          variantPrompt: imageMetadata?.variant_prompt as string | undefined,
          outfitId: imageMetadata?.outfit_id as string | undefined,
        };
      })
    );

    // 10. Filter out images without valid download URLs
    const validImages = images.filter((img) => img.signedUrl);

    logger.info('[Image History] Fetched image history', {
      context: 'api/images/history',
      metadata: {
        userId: user.id,
        bookId,
        entityType,
        entityId,
        totalFound: filteredJobs.length,
        validImages: validImages.length,
      },
    });

    const response: ImageHistoryResponse = {
      images: validImages,
      entityId,
      entityType,
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'image-history',
      apiPath: 'api/images/history.GET',
    });
  }
}
