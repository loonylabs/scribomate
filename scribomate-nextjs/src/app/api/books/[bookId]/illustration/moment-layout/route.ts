/**
 * Moment Layout API
 *
 * PUT /api/books/:bookId/illustration/moment-layout
 * Saves moment layout settings to book_data.illustration.momentLayout.
 *
 * GET /api/books/:bookId/illustration/moment-layout
 * Retrieves current moment layout settings.
 *
 * @since Moment Layout Refactoring v2.0 (renamed from pdf-settings)
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors, validateBody, successResponse } from '@/lib/api';
import type { IllustrationData } from '@/shared/types/tti.types';
import type { MomentLayout } from '@/shared/types/tti.layout.types';
import type { Json } from '@/lib/supabase/database.types';

type RouteContext = {
  params: Promise<{ bookId: string }>;
};

// Validation schema for placement
const momentPlacementSchema = z.object({
  afterParagraphIndex: z.number().int().min(-1),
  setAt: z.string(),
  snapPointKey: z.string().optional(),
});

// Validation schema for animation data (Story 5: Timeline)
const clipAnimationDataSchema = z.object({
  startPosition: z.object({ x: z.number(), y: z.number() }),
  startScale: z.number(),
  endPosition: z.object({ x: z.number(), y: z.number() }),
  endScale: z.number(),
  preset: z.string(),
  easing: z.string(),
  fadeIn: z.object({ duration: z.number() }).optional(),
  fadeOut: z.object({ duration: z.number() }).optional(),
  entryTransition: z.object({ type: z.string(), duration: z.number() }).optional(),
  exitTransition: z.object({ type: z.string(), duration: z.number() }).optional(),
  emphasis: z.object({ type: z.string(), intensity: z.number(), speed: z.number() }).optional(),
});

// Validation schema for video settings data (Story 6)
const videoSettingsDataSchema = z.object({
  originalDuration: z.number(),
  trimStart: z.number(),
  trimEnd: z.number(),
  volume: z.number(),
  muted: z.boolean(),
  playbackRate: z.number(),
});

// Validation schema for timeline clip data (Story 5 + Story 6: video clips + Story 7: SFX clips + Story 8: Music clips + Overlay clips)
const timelineClipDataSchema = z.object({
  id: z.string(),
  momentId: z.string(),
  sectionId: z.string(),
  startTime: z.number(),
  endTime: z.number(),
  animation: clipAnimationDataSchema,
  title: z.string().optional(),
  type: z.enum(['image', 'video', 'sfx', 'music', 'overlay', 'text-overlay']).optional(),
  imageUrl: z.string().optional(),
  imageMode: z.enum(['live', 'static']).optional(),
  linkedToClipId: z.string().optional(),
  videoUrl: z.string().optional(),
  videoGdriveFileId: z.string().optional(),
  videoSettings: videoSettingsDataSchema.optional(),
  sfxUrl: z.string().optional(),
  sfxGdriveFileId: z.string().optional(),
  sfxPath: z.string().optional(),
  category: z.string().optional(),
  sfxVolume: z.number().optional(),
  sfxPlaybackRate: z.number().optional(),
  sfxSourceOffset: z.number().optional(),
  musicUrl: z.string().optional(),
  musicGdriveFileId: z.string().optional(),
  musicPath: z.string().optional(),
  musicVolume: z.number().optional(),
  musicPlaybackRate: z.number().optional(),
  musicSourceOffset: z.number().optional(),
  // Overlay clip fields
  overlayUrl: z.string().optional(),
  overlayPath: z.string().optional(),
  overlayCategory: z.string().optional(),
  overlayPositionX: z.number().optional(),
  overlayPositionY: z.number().optional(),
  overlayScale: z.number().optional(),
  overlayOpacity: z.number().optional(),
  // Text overlay clip fields (nested settings object)
  textOverlaySettings: z.object({
    text: z.string(),
    fontFamily: z.string(),
    fontSize: z.number(),
    fontWeight: z.enum(['normal', 'bold']),
    fontStyle: z.enum(['normal', 'italic']),
    textAlign: z.enum(['left', 'center', 'right']),
    lineHeight: z.number(),
    letterSpacing: z.number(),
    textColor: z.string(),
    backgroundColor: z.string(),
    backgroundEnabled: z.boolean(),
    backgroundPadding: z.number(),
    backgroundBorderRadius: z.number(),
    textShadowEnabled: z.boolean(),
    textShadowColor: z.string(),
    textShadowBlur: z.number(),
    textShadowOffsetX: z.number(),
    textShadowOffsetY: z.number(),
    positionX: z.number(),
    positionY: z.number(),
    scale: z.number(),
    opacity: z.number(),
    entryTransition: z.object({ type: z.string(), duration: z.number() }).optional(),
    exitTransition: z.object({ type: z.string(), duration: z.number() }).optional(),
  }).optional(),
});

// Validation schema for audio segment data (Story 5)
// IMPORTANT: Keep in sync with the AudioSegmentData interface in
// src/shared/types/tti.animation.types.ts. Fields missing here are silently
// stripped by Zod on every API write, so adding a field to the runtime
// model without updating this schema causes silent data loss on save.
const audioSegmentDataSchema = z.object({
  id: z.string(),
  sectionId: z.string(),
  sourceStart: z.number(),
  sourceEnd: z.number(),
  sourceDuration: z.number(),
  timelineStart: z.number(),
  timelineEnd: z.number(),
  playbackRate: z.number(),
  volume: z.number().min(0).max(1).optional(),
  fadeIn: z.object({
    duration: z.number(),
    // `type: 'opacity'` is a legacy discriminator from the Image-Fade system
    // that the runtime FadeConfig type keeps as a required field.
    // Default it here so old records without the field still validate.
    type: z.literal('opacity').default('opacity'),
  }).optional(),
  fadeOut: z.object({
    duration: z.number(),
    type: z.literal('opacity').default('opacity'),
  }).optional(),
  label: z.string().optional(),
});

// Validation schema for audio edit data (Story 5)
const audioEditDataSchema = z.object({
  audioUrl: z.string(),
  audioDuration: z.number(),
  segments: z.array(audioSegmentDataSchema),
  totalDuration: z.number(),
});

// Validation schema for clip transition data (Story 5)
const clipTransitionDataSchema = z.object({
  fromClipId: z.string(),
  toClipId: z.string(),
  type: z.enum(['none', 'crossfade', 'fade-to-black', 'dip-to-white']),
  duration: z.number(),
});

// Validation schema for timeline layout data (Story 5)
// Uses .passthrough() to preserve additional fields like watermark and karaoke configs
// that are added by createTimelineLayoutData() but not explicitly in the schema.
const timelineLayoutDataSchema = z.object({
  clips: z.array(timelineClipDataSchema),
  audioEdits: z.record(z.string(), audioEditDataSchema),
  transitions: z.array(clipTransitionDataSchema),
  version: z.number(),
  updatedAt: z.string(),
}).passthrough();

// Validation schema for PUT request
const momentLayoutSchema = z.object({
  selectedMoments: z.record(z.string(), z.array(z.string())),
  momentPlacements: z.record(z.string(), momentPlacementSchema).optional(),
  emptySnapPoints: z.record(z.string(), z.array(z.string())).optional(),
  timeline: timelineLayoutDataSchema.optional(),
  /** Per-language timeline data (TR04). Keys are locale codes. */
  timelineByLocale: z.record(z.string(), timelineLayoutDataSchema).optional(),
});

/**
 * GET - Retrieve moment layout settings
 */
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    const { data: book, error } = await supabase.from('cnt_books')
      .select('id, book_data')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (error || !book) {
      return errors.notFound('Book');
    }

    const bookData = book.book_data as { illustration?: IllustrationData } | null;
    // Support both new momentLayout and legacy pdfSettings
    const momentLayout = bookData?.illustration?.momentLayout || bookData?.illustration?.pdfSettings || null;

    return successResponse({
      momentLayout,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Get moment layout error', {
      context: 'api/books/[bookId]/illustration/moment-layout.GET',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

/**
 * PUT - Update moment layout settings
 */
export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const { bookId } = await context.params;

    // Validate request body
    const body = await request.json();
    const validation = validateBody(body, momentLayoutSchema);

    if (!validation.success) {
      return validation.response;
    }

    const { selectedMoments, momentPlacements, emptySnapPoints, timeline, timelineByLocale } = validation.data;

    // Fetch current book data
    const { data: book, error: fetchError } = await supabase.from('cnt_books')
      .select('id, book_data, version')
      .eq('id', bookId)
      .eq('user_id', user.id)
      .single();

    if (fetchError || !book) {
      return errors.notFound('Book');
    }

    // Preserve existing timeline if not provided in this request.
    // useMomentLayout saves selectedMoments/placements without timeline —
    // without this, every debounced save would wipe the timeline data.
    const existingIllustration = (book.book_data as Record<string, unknown> | null)
      ?.illustration as Record<string, unknown> | undefined;
    const existingMomentLayout = existingIllustration?.momentLayout as Record<string, unknown> | undefined;
    const currentTimeline = existingMomentLayout?.timeline;
    const currentTimelineByLocale = existingMomentLayout?.timelineByLocale;

    // Build new moment layout
    const momentLayout: MomentLayout = {
      selectedMoments,
      momentPlacements: momentPlacements || {},
      emptySnapPoints: emptySnapPoints || {},
      updatedAt: new Date().toISOString(),
      // Story 5: Timeline data — use provided value, fall back to existing in DB
      ...(timeline
        ? { timeline }
        : currentTimeline
          ? { timeline: currentTimeline as MomentLayout['timeline'] }
          : {}),
      // TR04: Per-language timeline data — use provided value, fall back to existing
      ...(timelineByLocale
        ? { timelineByLocale }
        : currentTimelineByLocale
          ? { timelineByLocale: currentTimelineByLocale as MomentLayout['timelineByLocale'] }
          : {}),
    };

    // Merge into existing book_data
    const currentBookData = (book.book_data || {}) as Record<string, unknown>;
    const currentIllustration = currentBookData.illustration || {
      sections: {},
    };

    const updatedIllustration: Record<string, unknown> = {
      ...currentIllustration as Record<string, unknown>,
      momentLayout,
    };

    // Remove legacy pdfSettings if it exists
    delete updatedIllustration.pdfSettings;

    const updatedBookData = {
      ...currentBookData,
      illustration: updatedIllustration,
    };

    // Update book
    const { data: updatedBook, error: updateError } = await supabase.from('cnt_books')
      .update({
        book_data: updatedBookData as unknown as Json,
        version: (book.version || 0) + 1,
      })
      .eq('id', bookId)
      .eq('user_id', user.id)
      .select('id')
      .single();

    if (updateError || !updatedBook) {
      logger.error('Failed to update moment layout', {
        context: 'api/books/[bookId]/illustration/moment-layout.PUT',
        error: updateError?.message,
      });
      return errors.internal('Failed to save moment layout');
    }

    logger.info('Moment layout updated', {
      context: 'api/books/[bookId]/illustration/moment-layout.PUT',
      metadata: {
        bookId,
        userId: user.id,
        sectionCount: Object.keys(selectedMoments).length,
      },
    });

    return successResponse({
      momentLayout,
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Update moment layout error', {
      context: 'api/books/[bookId]/illustration/moment-layout.PUT',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}
