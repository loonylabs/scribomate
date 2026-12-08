/**
 * POST /api/exports/character-image/initiate
 *
 * Initiates an asynchronous character image export job.
 * Works for any character (protagonist or secondary characters).
 * Creates a job record, spawns a worker, and returns immediately.
 *
 * @since Multi-Character Feature v1.0
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  ExportJobOrchestrator,
  createExportServiceClient,
  markJobError,
  type ExportConfig,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { estimateTTICredits } from '@/lib/quota/estimators';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { logger } from '@/lib/logging';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
// Worker + types live in a sibling file (Next.js 16 rejects non-handler
// exports from route.ts). The IllustratedBookLitePipelineOrchestrator and
// the unit-test fixture also import from there.
import {
  processCharacterImageJob,
  type CharacterImageParams,
  type CharacterImageContext,
} from './processCharacterImageJob';

// Set max duration for API route (2 minutes)
export const maxDuration = 120;

// Request validation schema
const CharacterImageParamsSchema = z.object({
  bookId: z.string().uuid(),
  characterId: z.string().min(1),
  variantId: z.string().optional(),
  characterName: z.string().min(1),
  visualDescription: z.string().min(1),
  styleReferenceIds: z.array(z.string()).max(1).optional(),
  characterReferenceStoragePath: z.string().optional(),
  optimizedPrompt: z.string().min(1, 'optimizedPrompt is required — call /api/ai/illustration/generate-character-prompt first'),
  worldId: z.string().uuid().optional(),
  entityId: z.string().uuid().optional(),
  ttiModel: z.string().optional(),
});

/**
 * Export configuration for character images
 */
const characterImageConfig: ExportConfig<CharacterImageParams, CharacterImageContext> = {
  exportType: 'character-image',
  requestSchema: CharacterImageParamsSchema,
  logPrefix: '[Character Image Export]',

  // Canonical estimate path — shares the estimator with the worker.
  estimateCost: async (params, _context) =>
    estimateTTICredits({
      model: params.ttiModel ?? null,
      supabase: createExportServiceClient(),
      // Floor for FLUX.2 reference pricing — worker deducts the exact count.
      referenceImageCount: params.styleReferenceIds?.length ?? 0,
    }),

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: null, // Character images don't have a section
    export_type: 'character-image',
    // Store character ID in metadata via initialMetadata
  }),

  // Initial metadata to store character info
  initialMetadata: (params) => ({
    image: {
      character_id: params.characterId,
      character_name: params.characterName,
      ...(params.variantId && { variant_id: params.variantId }),
      ...(params.worldId && { world_id: params.worldId }),
      ...(params.entityId && { entity_id: params.entityId }),
    },
  }),

  // Return impossible filter so orchestrator's generic duplicate check never matches.
  // Actual per-character duplicate detection is handled in preValidation below.
  duplicateFilters: () => ({
    id: '00000000-0000-0000-0000-000000000000',
  }),

  preValidation: async (params, userId, _supabase) => {
    // Validate TTI model access (if user-provided)
    if (params.ttiModel) {
      try {
        await validateModelAccess(params.ttiModel, userId);
      } catch (error) {
        return { valid: false, error: error instanceof Error ? error.message : 'Model access denied' };
      }
    }

    // Per-character duplicate detection using JSONB metadata filter.
    // Uses service client because RLS blocks UPDATE on sys_jobs_export for auth clients.
    const serviceClient = createExportServiceClient();
    const { data: existing } = await serviceClient
      .from('sys_jobs_export')
      .select('id, status, started_at, created_at')
      .eq('user_id', userId)
      .eq('book_id', params.bookId)
      .eq('export_type', 'character-image')
      .in('status', ['PENDING', 'PROCESSING'])
      .contains('metadata', { image: { character_id: params.characterId } } as unknown as Record<string, unknown>)
      .limit(1);

    if (existing && existing.length > 0) {
      const job = existing[0];
      const jobTime = job.started_at || job.created_at;
      const elapsedMs = jobTime ? Date.now() - new Date(jobTime).getTime() : 0;
      const STALE_THRESHOLD_MS = 3 * 60 * 1000; // 3 minutes for image jobs

      if (elapsedMs > STALE_THRESHOLD_MS) {
        // Auto-recover stale job
        await markJobError(serviceClient, job.id, `Auto-recovered: stuck in ${job.status} for ${Math.round(elapsedMs / 1000)}s`);
        return { valid: true };
      }

      return {
        valid: false,
        error: `Character image generation for this character is already in progress.`,
      };
    }

    return { valid: true };
  },

  fetchContext: async (params, _userId, supabase) => {
    const { data: book, error } = await supabase
      .from('cnt_books')
      .select('title')
      .eq('id', params.bookId)
      .single();

    if (error || !book) {
      throw new Error('Book not found');
    }

    return {
      bookTitle: book.title || 'Untitled',
    };
  },

  processJob: async (jobId, userId, params, context) => {
    // Spawn background worker (non-blocking)
    processCharacterImageJob(jobId, userId, params, context).catch((err) => {
      logger.error('Background worker error', { context: 'Character Image Export', error: String(err) });
    });
  },

  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING' as const,
    bookId: params.bookId,
    characterId: params.characterId,
    characterName: params.characterName,
    bookTitle: context.bookTitle,
    estimatedWaitMs: EXPORT_CONFIG.timeouts.characterImage,
    message: 'Character image generation started',
  }),
};

/**
 * POST handler
 */
export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(characterImageConfig);
  return orchestrator.handle(request);
}
