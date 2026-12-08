/**
 * POST /api/images/delete-image
 *
 * Deletes an illustration image (character, moment, or variant).
 *
 * Delete logic:
 * - **Base image WITHOUT variants:** Delete storage file, clear book_data reference,
 *   soft-delete sys_jobs_export row (keep billing data).
 * - **Base image WITH variants:** Blocked (409). User must promote a variant to base first.
 * - **Variant image:** Delete storage file, soft-delete sys_jobs_export row.
 *   If variant is currently active on a moment/character, also clear book_data reference.
 *
 * Soft-delete = set file_url=null, metadata.deleted=true. Billing fields stay intact.
 *
 * @since Image Delete Feature
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthWithClient, errors, handleAPIError } from '@/lib/api';
import { getAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { uuidSchema } from '@/lib/api/schemas/common.schema';
import { deleteImage } from '@/lib/tti/ttiService';
import { getStorageRef } from '@/lib/services/exports/storageMetadataHelpers';
import { getStorageProvider } from '@/lib/storage';
import { findJobByStoragePath } from '@/lib/services/exports/jobQueries';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';
import type { IllustrationData } from '@/shared/types/tti.types';
import type { IllustrationCharacter } from '@/shared/types/tti.character.types';
import type { SectionIllustration } from '@/shared/types/tti.moment.types';
import type { ExportJobMetadata } from '@/lib/services/exports/exportJobMetadata.types';
import type { ThumbnailData } from '@/types/series.types';

// =============================================================================
// Request Validation
// =============================================================================

const deleteImageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('character'),
    bookId: uuidSchema,
    characterId: z.string().min(1),
  }),
  z.object({
    type: z.literal('moment'),
    bookId: uuidSchema,
    sectionId: z.string().min(1),
    momentId: z.string().min(1),
  }),
  z.object({
    type: z.literal('variant'),
    bookId: uuidSchema,
    jobId: uuidSchema,
  }),
  z.object({
    type: z.literal('thumbnail'),
    bookId: uuidSchema,
    generatedAt: z.string().min(1),
  }),
]);

type DeleteImageRequest = z.infer<typeof deleteImageSchema>;

// =============================================================================
// Helpers
// =============================================================================

/**
 * Soft-delete a sys_jobs_export row: null out file_url, set metadata.deleted = true.
 * Preserves all billing fields (credits_deducted, cost_dollars, etc.).
 */
async function softDeleteJob(
  adminClient: ReturnType<typeof getAdminClient>,
  jobId: string,
  userId: string
): Promise<void> {
  const { data: job, error: fetchError } = await adminClient
    .from('sys_jobs_export')
    .select('id, metadata')
    .eq('id', jobId)
    .eq('user_id', userId)
    .single();

  if (fetchError || !job) {
    logger.warn('[delete-image] Job not found for soft-delete', {
      context: 'api/images/delete-image',
      metadata: { jobId },
    });
    return;
  }

  const metadata = (job.metadata as Record<string, unknown>) || {};
  const { error: updateError } = await adminClient
    .from('sys_jobs_export')
    .update({
      file_url: null,
      metadata: { ...metadata, deleted: true },
    })
    .eq('id', jobId)
    .eq('user_id', userId);

  if (updateError) {
    logger.error('[delete-image] Failed to soft-delete job', {
      context: 'api/images/delete-image',
      metadata: { jobId, error: updateError.message },
    });
  }
}

/**
 * Delete the actual storage file. Handles both Supabase and GDrive.
 * Non-fatal: logs warnings but doesn't throw.
 */
async function deleteStorageFile(
  jobMetadata: Record<string, unknown> | null,
  storagePath: string,
  userId: string
): Promise<void> {
  // Try GDSA-04 storage reference first
  const typedMetadata = jobMetadata as ExportJobMetadata | null;
  const storageRef = typedMetadata ? getStorageRef(typedMetadata) : null;
  if (storageRef) {
    try {
      // The ref carries its own provider; a legacy 'supabase' ref makes the factory
      // throw, which lands in the storagePath fallback below.
      const provider = storageRef.provider;
      const adapter = getStorageProvider(provider);

      // Resolve OAuth token for GDrive deletion
      let authToken: string | undefined;
      if (provider === 'google_drive') {
        const supabase = await createClient();
        const token = await getValidTokenWithLiveCheck(supabase, userId, 'google');
        authToken = token || undefined;
      }

      await adapter.deleteFile(storageRef, authToken);
      return;
    } catch (error) {
      logger.warn('[delete-image] StorageRef deletion failed, falling back to storagePath', {
        context: 'api/images/delete-image',
        metadata: { error: error instanceof Error ? error.message : 'Unknown' },
      });
    }
  }

  // Fallback: delete via legacy storagePath (Supabase bucket)
  if (storagePath) {
    try {
      await deleteImage(storagePath);
    } catch (error) {
      logger.warn('[delete-image] Storage file deletion failed (non-fatal)', {
        context: 'api/images/delete-image',
        metadata: { storagePath, error: error instanceof Error ? error.message : 'Unknown' },
      });
    }
  }
}

/**
 * Count variants for a given storage path (base image).
 * Variants have metadata.image.variant_of = storagePath.
 */
async function countVariants(
  adminClient: ReturnType<typeof getAdminClient>,
  userId: string,
  bookId: string,
  storagePath: string
): Promise<number> {
  // Query all completed jobs where variant_of matches this storagePath
  const { data: jobs, error } = await adminClient
    .from('sys_jobs_export')
    .select('id, metadata')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .eq('status', 'COMPLETED')
    // No file_url filter — soft-delete is signalled via metadata.deleted (checked in JS below).
    ;

  if (error || !jobs) return 0;

  return jobs.filter((job) => {
    const meta = job.metadata as Record<string, any> | null;
    return meta?.image?.variant_of === storagePath && !meta?.deleted;
  }).length;
}

// =============================================================================
// POST handler
// =============================================================================

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate
    const { user, supabase } = await requireAuthWithClient();

    // 2. Parse & validate body
    const body = await request.json();
    const parseResult = deleteImageSchema.safeParse(body);
    if (!parseResult.success) {
      return errors.validation(parseResult.error.issues[0]?.message || 'Invalid request body');
    }

    const params = parseResult.data;
    const adminClient = getAdminClient();

    // 3. Handle based on type
    if (params.type === 'character') {
      return handleDeleteCharacterImage(params, user.id, supabase, adminClient);
    } else if (params.type === 'moment') {
      return handleDeleteMomentImage(params, user.id, supabase, adminClient);
    } else if (params.type === 'thumbnail') {
      return handleDeleteThumbnail(params, user.id, supabase, adminClient);
    } else {
      return handleDeleteVariant(params, user.id, supabase, adminClient);
    }
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'delete-image',
      apiPath: 'api/images/delete-image.POST',
    });
  }
}

// =============================================================================
// Delete Character Image
// =============================================================================

async function handleDeleteCharacterImage(
  params: Extract<DeleteImageRequest, { type: 'character' }>,
  userId: string,
  supabase: Awaited<ReturnType<typeof requireAuthWithClient>>['supabase'],
  adminClient: ReturnType<typeof getAdminClient>
) {
  const { bookId, characterId } = params;

  // Fetch book data
  const { data: book, error: fetchError } = await supabase
    .from('cnt_books')
    .select('book_data, version')
    .eq('id', bookId)
    .eq('user_id', userId)
    .single();

  if (fetchError || !book) {
    return errors.notFound('Book');
  }

  const bookData = (book as any).book_data || {};
  const illustration = bookData.illustration as IllustrationData | undefined;
  const characters = illustration?.characters || [];
  const character = characters.find((c: IllustrationCharacter) => c.id === characterId);

  // R40: Read image from active render slot (variantRenders[activeVariantId] or defaultRender).
  const activeRender = character?.activeVariantId
    ? character.variantRenders?.[character.activeVariantId]
    : character?.defaultRender;

  if (!activeRender?.image?.storagePath) {
    return errors.validation('Character has no image to delete');
  }

  const storagePath = activeRender.image.storagePath;

  // Check for variants
  const variantCount = await countVariants(adminClient, userId, bookId, storagePath);
  if (variantCount > 0) {
    return NextResponse.json(
      {
        success: false,
        error: { code: 'HAS_VARIANTS', message: 'Base image has variants', variantCount },
      },
      { status: 409 }
    );
  }

  // Find the sys_jobs_export row
  const job = await findJobByStoragePath(adminClient, userId, bookId, storagePath, ['character-image']);

  // Delete storage file
  await deleteStorageFile(job?.metadata ?? null, storagePath, userId);

  // Soft-delete job (if found)
  if (job) {
    await softDeleteJob(adminClient, job.id, userId);
  }

  // Clear book_data reference — remove image from the active render slot
  const updatedCharacters = characters.map((c: IllustrationCharacter) => {
    if (c.id !== characterId) return c;
    const activeVariantId = c.activeVariantId;
    if (activeVariantId) {
      const existing = c.variantRenders?.[activeVariantId];
      if (!existing) return c;
      const { image: _image, ...restRender } = existing;
      return {
        ...c,
        variantRenders: {
          ...(c.variantRenders || {}),
          [activeVariantId]: restRender,
        },
      };
    }
    if (!c.defaultRender) return c;
    const { image: _image, ...restDefault } = c.defaultRender;
    return { ...c, defaultRender: restDefault };
  });
  const updatedIllustration = { ...illustration, characters: updatedCharacters };
  const updatedBookData = { ...bookData, illustration: updatedIllustration };

  const { error: updateError } = await supabase
    .from('cnt_books')
    .update({
      book_data: updatedBookData,
      version: ((book as any).version || 0) + 1,
    })
    .eq('id', bookId)
    .eq('user_id', userId);

  if (updateError) {
    logger.error('[delete-image] Failed to update book_data for character', {
      context: 'api/images/delete-image',
      metadata: { bookId, characterId, error: updateError.message },
    });
    return errors.internal('Failed to update book data');
  }

  logger.info('[delete-image] Character image deleted', {
    context: 'api/images/delete-image',
    metadata: { bookId, characterId, storagePath, jobId: job?.id },
  });

  return NextResponse.json({ success: true, type: 'character', characterId }, { status: 200 });
}

// =============================================================================
// Delete Moment Image
// =============================================================================

async function handleDeleteMomentImage(
  params: Extract<DeleteImageRequest, { type: 'moment' }>,
  userId: string,
  supabase: Awaited<ReturnType<typeof requireAuthWithClient>>['supabase'],
  adminClient: ReturnType<typeof getAdminClient>
) {
  const { bookId, sectionId, momentId } = params;

  // Fetch book data
  const { data: book, error: fetchError } = await supabase
    .from('cnt_books')
    .select('book_data, version')
    .eq('id', bookId)
    .eq('user_id', userId)
    .single();

  if (fetchError || !book) {
    return errors.notFound('Book');
  }

  const bookData = (book as any).book_data || {};
  const illustration = bookData.illustration as IllustrationData | undefined;
  const section = illustration?.sections?.[sectionId];

  if (!section || !('moments' in section)) {
    return errors.validation('Section not found or has no moments');
  }

  const sectionData = section as SectionIllustration;
  const moment = sectionData.moments?.find((m) => m.id === momentId);

  if (!moment?.image?.storagePath) {
    return errors.validation('Moment has no image to delete');
  }

  const storagePath = moment.image.storagePath;

  // Check for variants
  const variantCount = await countVariants(adminClient, userId, bookId, storagePath);
  if (variantCount > 0) {
    return NextResponse.json(
      {
        success: false,
        error: { code: 'HAS_VARIANTS', message: 'Base image has variants', variantCount },
      },
      { status: 409 }
    );
  }

  // Find the sys_jobs_export row
  const job = await findJobByStoragePath(
    adminClient, userId, bookId, storagePath,
    ['section-image', 'section-image-variant', 'section-image-masking']
  );

  // Delete storage file
  await deleteStorageFile(job?.metadata ?? null, storagePath, userId);

  // Soft-delete job (if found)
  if (job) {
    await softDeleteJob(adminClient, job.id, userId);
  }

  // Clear moment image in book_data
  const updatedMoments = sectionData.moments.map((m) =>
    m.id === momentId ? { ...m, image: undefined } : m
  );
  const updatedIllustration: IllustrationData = {
    ...illustration!,
    sections: {
      ...illustration!.sections,
      [sectionId]: { ...sectionData, moments: updatedMoments },
    },
  };
  const updatedBookData = { ...bookData, illustration: updatedIllustration };

  const { error: updateError } = await supabase
    .from('cnt_books')
    .update({
      book_data: updatedBookData,
      version: ((book as any).version || 0) + 1,
    })
    .eq('id', bookId)
    .eq('user_id', userId);

  if (updateError) {
    logger.error('[delete-image] Failed to update book_data for moment', {
      context: 'api/images/delete-image',
      metadata: { bookId, sectionId, momentId, error: updateError.message },
    });
    return errors.internal('Failed to update book data');
  }

  logger.info('[delete-image] Moment image deleted', {
    context: 'api/images/delete-image',
    metadata: { bookId, sectionId, momentId, storagePath, jobId: job?.id },
  });

  return NextResponse.json({ success: true, type: 'moment', sectionId, momentId }, { status: 200 });
}

// =============================================================================
// Delete Variant
// =============================================================================

async function handleDeleteVariant(
  params: Extract<DeleteImageRequest, { type: 'variant' }>,
  userId: string,
  supabase: Awaited<ReturnType<typeof requireAuthWithClient>>['supabase'],
  adminClient: ReturnType<typeof getAdminClient>
) {
  const { bookId, jobId } = params;

  // Fetch the job
  const { data: job, error: fetchError } = await adminClient
    .from('sys_jobs_export')
    .select('id, metadata, file_url, book_id')
    .eq('id', jobId)
    .eq('user_id', userId)
    .single();

  if (fetchError || !job) {
    return errors.notFound('Export job');
  }

  if (job.book_id !== bookId) {
    return errors.notFound('Export job');
  }

  const metadata = job.metadata as Record<string, any> | null;
  if (metadata?.deleted) {
    return errors.validation('Image is already deleted');
  }

  const storagePath = metadata?.image?.storage_path || '';
  const isVariant = !!metadata?.image?.variant_of;

  // If this is a base image (not a variant), check for variants
  if (!isVariant) {
    const variantCount = await countVariants(adminClient, userId, bookId, storagePath);
    if (variantCount > 0) {
      return NextResponse.json(
        {
          success: false,
          error: { code: 'HAS_VARIANTS', message: 'Base image has variants', variantCount },
        },
        { status: 409 }
      );
    }
  }

  // Delete storage file
  await deleteStorageFile(metadata, storagePath, userId);

  // Soft-delete the job
  await softDeleteJob(adminClient, jobId, userId);

  // Check if this variant/image is currently active in book_data
  // If so, clear the reference
  const entityType = metadata?.image?.character_id ? 'character' : 'moment';
  const entityId = metadata?.image?.character_id || metadata?.image?.moment_id;

  if (entityId && storagePath) {
    await clearActiveImageIfMatch(supabase, userId, bookId, entityType, entityId, storagePath);
  }

  logger.info('[delete-image] Variant/image deleted', {
    context: 'api/images/delete-image',
    metadata: { bookId, jobId, storagePath, isVariant, entityType, entityId },
  });

  return NextResponse.json({ success: true, type: 'variant', jobId }, { status: 200 });
}

// =============================================================================
// Delete Thumbnail
// =============================================================================

async function handleDeleteThumbnail(
  params: Extract<DeleteImageRequest, { type: 'thumbnail' }>,
  userId: string,
  supabase: Awaited<ReturnType<typeof requireAuthWithClient>>['supabase'],
  adminClient: ReturnType<typeof getAdminClient>
) {
  const { bookId, generatedAt } = params;

  // Fetch book data
  const { data: book, error: fetchError } = await supabase
    .from('cnt_books')
    .select('book_data, version')
    .eq('id', bookId)
    .eq('user_id', userId)
    .single();

  if (fetchError || !book) {
    return errors.notFound('Book');
  }

  const bookData = (book as any).book_data || {};
  const bookObj = bookData.book || {};

  // Read thumbnails array (with backward compat for legacy single thumbnail)
  let thumbnails: ThumbnailData[] = [];
  if (Array.isArray(bookObj.thumbnails)) {
    thumbnails = bookObj.thumbnails;
  } else if (bookObj.thumbnail && typeof bookObj.thumbnail === 'object') {
    thumbnails = [bookObj.thumbnail as ThumbnailData];
  }

  // Find thumbnail by generatedAt
  const thumbIndex = thumbnails.findIndex((t) => t.generatedAt === generatedAt);
  if (thumbIndex === -1) {
    return errors.validation('Thumbnail not found');
  }

  const thumbnail = thumbnails[thumbIndex];
  const storageRef = thumbnail.storageRef;
  const storagePath = storageRef && 'path' in storageRef ? storageRef.path : '';

  // Find the sys_jobs_export row (if exists)
  let job: { id: string; metadata: Record<string, unknown> | null } | null = null;
  if (storagePath) {
    // Search by storage path in thumbnail jobs
    const { data: jobs, error: jobError } = await adminClient
      .from('sys_jobs_export')
      .select('id, metadata')
      .eq('user_id', userId)
      .eq('book_id', bookId)
      .eq('export_type', 'thumbnail')
      .eq('status', 'COMPLETED')
      // No file_url filter — soft-delete is signalled via metadata.deleted (checked in JS below).
    ;

    if (!jobError && jobs) {
      job = jobs.find((j) => {
        const meta = j.metadata as Record<string, any> | null;
        return !meta?.deleted;
      }) as { id: string; metadata: Record<string, unknown> | null } | undefined ?? null;
    }
  }

  // Delete storage file
  if (storagePath) {
    await deleteStorageFile(job?.metadata ?? null, storagePath, userId);
  }

  // Soft-delete job (if found)
  if (job) {
    await softDeleteJob(adminClient, job.id, userId);
  }

  // Remove from thumbnails array and recalculate activeThumbnailIndex
  const updatedThumbnails = thumbnails.filter((_, i) => i !== thumbIndex);
  let activeIndex = bookObj.activeThumbnailIndex ?? 0;
  if (activeIndex >= updatedThumbnails.length) {
    activeIndex = Math.max(0, updatedThumbnails.length - 1);
  }

  // Clear legacy thumbnail field if present
  const { thumbnail: _legacy, ...restBookObj } = bookObj;
  const updatedBookData = {
    ...bookData,
    book: {
      ...restBookObj,
      thumbnails: updatedThumbnails,
      activeThumbnailIndex: updatedThumbnails.length > 0 ? activeIndex : undefined,
    },
  };

  const { error: updateError } = await supabase
    .from('cnt_books')
    .update({
      book_data: updatedBookData,
      version: ((book as any).version || 0) + 1,
    })
    .eq('id', bookId)
    .eq('user_id', userId);

  if (updateError) {
    logger.error('[delete-image] Failed to update book_data for thumbnail', {
      context: 'api/images/delete-image',
      metadata: { bookId, generatedAt, error: updateError.message },
    });
    return errors.internal('Failed to update book data');
  }

  logger.info('[delete-image] Thumbnail deleted', {
    context: 'api/images/delete-image',
    metadata: { bookId, generatedAt, storagePath, jobId: job?.id },
  });

  return NextResponse.json({ success: true, type: 'thumbnail', generatedAt }, { status: 200 });
}

/**
 * If the deleted image is currently the active image on a character/moment,
 * clear the reference in book_data.
 */
async function clearActiveImageIfMatch(
  supabase: Awaited<ReturnType<typeof requireAuthWithClient>>['supabase'],
  userId: string,
  bookId: string,
  entityType: 'character' | 'moment',
  entityId: string,
  deletedStoragePath: string
): Promise<void> {
  const { data: book, error: fetchError } = await supabase
    .from('cnt_books')
    .select('book_data, version')
    .eq('id', bookId)
    .eq('user_id', userId)
    .single();

  if (fetchError || !book) return;

  const bookData = (book as any).book_data || {};
  const illustration = bookData.illustration as IllustrationData | undefined;
  if (!illustration) return;

  let updated = false;
  let updatedIllustration = { ...illustration };

  if (entityType === 'character') {
    const characters = illustration.characters || [];
    const character = characters.find((c: IllustrationCharacter) => c.id === entityId);
    // R40: scan defaultRender + variantRenders for the matching storagePath.
    let matchedVariantId: string | undefined;
    let matchedDefault = false;
    if (character) {
      if (character.defaultRender?.image?.storagePath === deletedStoragePath) {
        matchedDefault = true;
      }
      if (character.variantRenders) {
        for (const [vid, render] of Object.entries(character.variantRenders)) {
          if (render?.image?.storagePath === deletedStoragePath) {
            matchedVariantId = vid;
            break;
          }
        }
      }
    }
    if (matchedDefault || matchedVariantId) {
      updatedIllustration = {
        ...illustration,
        characters: characters.map((c: IllustrationCharacter) => {
          if (c.id !== entityId) return c;
          if (matchedVariantId) {
            const existing = c.variantRenders?.[matchedVariantId];
            if (!existing) return c;
            const { image: _image, ...restRender } = existing;
            return {
              ...c,
              variantRenders: {
                ...(c.variantRenders || {}),
                [matchedVariantId]: restRender,
              },
            };
          }
          if (!c.defaultRender) return c;
          const { image: _image, ...restDefault } = c.defaultRender;
          return { ...c, defaultRender: restDefault };
        }),
      };
      updated = true;
    }
  } else {
    // Search through all sections for matching moment
    for (const [sectionId, section] of Object.entries(illustration.sections || {})) {
      if (!('moments' in (section as any))) continue;
      const sectionData = section as SectionIllustration;
      const moment = sectionData.moments?.find((m) => m.id === entityId);
      if (moment?.image?.storagePath === deletedStoragePath) {
        updatedIllustration = {
          ...illustration,
          sections: {
            ...illustration.sections,
            [sectionId]: {
              ...sectionData,
              moments: sectionData.moments.map((m) =>
                m.id === entityId ? { ...m, image: undefined } : m
              ),
            },
          },
        };
        updated = true;
        break;
      }
    }
  }

  if (!updated) return;

  const updatedBookData = { ...bookData, illustration: updatedIllustration };

  const { error: updateError } = await supabase
    .from('cnt_books')
    .update({
      book_data: updatedBookData,
      version: ((book as any).version || 0) + 1,
    })
    .eq('id', bookId)
    .eq('user_id', userId);

  if (updateError) {
    logger.warn('[delete-image] Failed to clear active image reference', {
      context: 'api/images/delete-image',
      metadata: { bookId, entityType, entityId, error: updateError.message },
    });
  }
}
