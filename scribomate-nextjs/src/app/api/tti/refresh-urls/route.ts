/**
 * POST /api/tti/refresh-urls
 *
 * Resolves permanent GDrive proxy URLs for TTI images.
 * Since GDrive proxy URLs don't expire, "refreshing" means looking up
 * the GDrive fileId from sys_jobs_export and constructing the proxy URL.
 *
 * @see Story TTI04: Section Images
 * @see GDS03: Fix GDrive-Broken Code Paths
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { buildJobLookupMap } from '@/lib/services/exports/exportJobLookup';
import { buildMediaRef } from '@/lib/services/exports/buildMediaRef';
import type { MediaRef } from '@/lib/storage/mediaRef.types';
import type { ExportType } from '@/lib/config/exports.config';

interface RefreshUrlsRequest {
  bookId: string;
  characterPaths?: Record<string, string>;
  sectionPaths?: Record<string, string>;
  momentPaths?: Record<string, string>;
}

interface RefreshUrlsResponse {
  /**
   * Maps `id → MediaRef`. Consumers feed these into `<GDriveImage mediaRef={...}>`
   * (or `useGDriveMediaBatch` for bulk resolution). No Railway egress.
   *
   * Replaces the old `*Urls` fields which carried Railway-proxy URLs.
   */
  characterRefs: Record<string, MediaRef>;
  sectionRefs: Record<string, MediaRef>;
  momentRefs: Record<string, MediaRef>;
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body: RefreshUrlsRequest = await request.json();

    if (!body.bookId) {
      return NextResponse.json({ error: 'bookId is required' }, { status: 400 });
    }

    // Batch-load all image export jobs for this book
    const jobLookup = await buildJobLookupMap(
      supabase, body.bookId, user.id,
      ['character-image', 'character-image-variant', 'section-image', 'section-image-variant', 'section-image-masking', 'thumbnail']
    );

    const characterRefs: Record<string, MediaRef> = {};
    const sectionRefs: Record<string, MediaRef> = {};
    const momentRefs: Record<string, MediaRef> = {};

    const collectRefs = (
      paths: Record<string, string> | undefined,
      target: Record<string, MediaRef>,
      defaultExportType: ExportType,
    ) => {
      if (!paths) return;
      for (const [id, storagePath] of Object.entries(paths)) {
        const job = jobLookup.get(storagePath);
        if (!job) continue;
        const ref = buildMediaRef(job, (job.export_type as ExportType) ?? defaultExportType);
        if (ref) target[id] = ref;
      }
    };

    collectRefs(body.characterPaths, characterRefs, 'character-image');
    collectRefs(body.sectionPaths, sectionRefs, 'section-image');
    collectRefs(body.momentPaths, momentRefs, 'section-image');

    logger.debug('[TTI] refresh-urls: built MediaRef map', {
      context: 'api/tti/refresh-urls',
      metadata: {
        bookId: body.bookId,
        characterCount: Object.keys(characterRefs).length,
        sectionCount: Object.keys(sectionRefs).length,
        momentCount: Object.keys(momentRefs).length,
      },
    });

    const response: RefreshUrlsResponse = {
      characterRefs,
      sectionRefs,
      momentRefs,
    };

    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error('[TTI] refresh-urls failed', {
      context: 'api/tti/refresh-urls',
      metadata: { error: message },
    });

    return NextResponse.json(
      { error: message || 'Failed to refresh URLs' },
      { status: 500 }
    );
  }
}
