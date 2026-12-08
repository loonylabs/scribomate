/**
 * POST /api/exports/section-image/initiate
 *
 * Initiates an asynchronous image export job for a moment illustration.
 * Supports multi-character reference images using Raw Mode (index-based references in prompt).
 *
 * Prerequisites:
 * - All characters in the moment must have generated images
 * - Style tags must be configured
 *
 * @since Image Export Feature v3.0 (Multi-Character)
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  ExportJobOrchestrator,
  createExportServiceClient,
  type ExportConfig,
  type ValidationResult,
} from '@/lib/services/exports/ExportJobOrchestrator';
import { EXPORT_CONFIG } from '@/lib/config/exports.config';
import { estimateTTICredits } from '@/lib/quota/estimators';
import { logger } from '@/lib/logging';
import { validateModelAccess } from '@/lib/api/validateModelAccess';
// Worker + types moved out of route.ts (Next.js 16 forbids non-handler exports).
import {
  processSectionImageJob,
  type SectionImageParams,
  type SectionImageContext,
} from './processSectionImageJob';

// Set max duration for API route (2 minutes)
export const maxDuration = 120;

// Request validation schema
const CharacterReferenceSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  storagePath: z.string(),
});

const SectionImageParamsSchema = z.object({
  bookId: z.string().uuid(),
  sectionId: z.string().uuid(),
  section: z.object({
    chapterIndex: z.number(),
    title: z.string(),
    content: z.string(),
    wordCount: z.number(),
  }),
  sectionIndex: z.number(),
  totalSections: z.number(),
  storyTitle: z.string(),
  momentId: z.string().uuid(),
  momentDescription: z.string(),
  characterReferences: z.array(CharacterReferenceSchema), // Can be empty for landscape/atmosphere images
  /** Optimized prompt from preprocessing (required) */
  optimizedPrompt: z.string().min(1, 'Optimized prompt is required'),
  /** Dry mode for debugging without API calls */
  dry: z.boolean().optional(),
  /** Optional style reference image IDs (max 1) */
  styleReferenceIds: z.array(z.string()).max(1).optional(),
  /** Aspect ratio for image generation (default: '1:1') */
  aspectRatio: z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional(),
  /** Optional: TTI model name from cfg_models */
  ttiModel: z.string().optional(),
  /** Optional: Multiple moment references for visual consistency (up to 3) */
  momentRefDataList: z.array(z.object({
    storagePath: z.string().min(1),
    sourceMomentId: z.string().uuid(),
  })).max(3).optional(),
  /** Optional: Moment style reference image for style anchoring (max 1) */
  momentStyleRefData: z.object({
    storagePath: z.string().min(1),
    sourceMomentId: z.string().uuid(),
  }).optional(),
  /** Optional: Moment mood reference image — color/light mood only (max 1) */
  momentMoodRefData: z.object({
    storagePath: z.string().min(1),
    sourceMomentId: z.string().uuid(),
  }).optional(),
});

/**
 * Export configuration for section images
 */
const sectionImageConfig: ExportConfig<SectionImageParams, SectionImageContext> = {
  exportType: 'section-image',
  requestSchema: SectionImageParamsSchema,
  logPrefix: '[Section Image Export]',

  // Initial metadata to store moment info and enable token storage
  initialMetadata: (params) => ({
    image: {
      moment_id: params.momentId,
      section_id: params.sectionId,
    },
  }),

  // Canonical estimate path — shares the estimator with the worker.
  // referenceImageCount is a params-based FLOOR (character + style refs);
  // moment-derived refs aren't known until the worker assembles them, so the
  // worker performs the exact FLUX.2 reference-aware deduction.
  estimateCost: async (params, _context) =>
    estimateTTICredits({
      model: params.ttiModel ?? null,
      supabase: createExportServiceClient(),
      referenceImageCount:
        params.characterReferences.length + (params.styleReferenceIds?.length ?? 0),
    }),

  // Pre-validation: Model access + check all character images exist
  preValidation: async (params, userId, supabase): Promise<ValidationResult> => {
    // Validate TTI model access (if user-provided)
    if (params.ttiModel) {
      try {
        await validateModelAccess(params.ttiModel, userId);
      } catch (error) {
        return { valid: false, error: error instanceof Error ? error.message : 'Model access denied' };
      }
    }

    // Character images live in the user's Google Drive and are validated during job
    // processing — pre-validation has no OAuth token for Drive access. (The former
    // Supabase-Storage existence check was removed with that backend, GDS02.)
    return { valid: true };
  },

  jobPayload: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
    export_type: 'section-image',
  }),

  // Note: moment_id is stored in metadata JSONB, not as a column.
  // One active job per section at a time (matches unique_active_export_job constraint).
  duplicateFilters: (userId, params) => ({
    user_id: userId,
    book_id: params.bookId,
    section_id: params.sectionId,
    export_type: 'section-image',
  }),

  fetchContext: async (params, _userId, supabase) => {
    const { data: section, error } = await supabase
      .from('cnt_book_sections')
      .select('name')
      .eq('id', params.sectionId)
      .single();

    if (error || !section) {
      throw new Error('Section not found');
    }

    return { sectionName: section.name };
  },

  processJob: async (jobId, userId, params, context) => {
    processSectionImageJob(jobId, userId, params, context).catch((err) => {
      logger.error('[Section Image Export] Background worker error', {
        context: 'processJob',
        metadata: { jobId, error: err instanceof Error ? err.message : String(err) },
      });
    });
  },

  buildResponse: (jobId, params, context) => ({
    success: true,
    jobId,
    status: 'PENDING' as const,
    sectionId: params.sectionId,
    sectionName: context.sectionName,
    momentId: params.momentId,
    characterCount: params.characterReferences.length,
    estimatedWaitMs: params.dry ? 1000 : EXPORT_CONFIG.timeouts.sectionImage,
    message: params.dry
      ? 'Dry run - validating prompt (no API call)'
      : 'Moment image generation started',
    dryRun: params.dry === true,
  }),
};

/**
 * POST handler
 */
export async function POST(request: NextRequest) {
  const orchestrator = new ExportJobOrchestrator(sectionImageConfig);
  return orchestrator.handle(request);
}
