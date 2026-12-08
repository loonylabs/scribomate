/**
 * API Route: List Overlay Files
 * GET /api/overlays/list
 *
 * Returns all available overlay effect images from the public overlay-effects bucket.
 */

import { NextResponse } from 'next/server';
import { getOverlayStorageService } from '@/lib/services/overlayStorage.service';

export async function GET() {
  try {
    const overlayService = getOverlayStorageService();
    const files = await overlayService.listOverlayFiles();

    return NextResponse.json({
      success: true,
      data: files,
    });
  } catch (error) {
    console.error('[API /overlays/list] Error:', error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to list overlay files',
      },
      { status: 500 }
    );
  }
}
