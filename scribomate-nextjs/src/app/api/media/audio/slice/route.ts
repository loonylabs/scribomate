/**
 * POST /api/media/audio/slice
 *
 * Slices a TTS audio segment and returns it as an MP3 download.
 *
 * This is a **stateless download endpoint** — it does NOT create a sys_jobs_export record.
 * Unlike persistent media (images, videos, user-uploaded audio), a segment download is an
 * ephemeral, on-demand operation: the user wants a quick local copy of a specific time range
 * from an existing TTS audio file. The source audio already has its own job record; creating
 * another one for every download would pollute the export history with transient artifacts
 * that have no lifecycle (no deletion, no gallery listing, no billing relevance).
 *
 * Flow:
 *   1. Client sends audioUrl (proxy URL containing GDrive fileId) + sourceStart + sourceEnd
 *   2. Server extracts fileId, fetches audio from Google Drive via user's OAuth token
 *   3. ffmpeg slices the segment and encodes to MP3
 *   4. Response streams back with Content-Disposition: attachment
 *
 * @since Audio Segment Download v1.0
 */

import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import { writeFile, mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { google } from 'googleapis';
import { requireAuthWithClient, handleAPIError } from '@/lib/api';
import { getValidTokenWithLiveCheck } from '@/lib/services/oauth/oauthTokenStorage.service';
import { logger } from '@/lib/logging';
import { z } from 'zod';

// =============================================================================
// Validation
// =============================================================================

const sliceRequestSchema = z.object({
  audioUrl: z.string().url(),
  sourceStart: z.number().min(0),
  sourceEnd: z.number().min(0),
  label: z.string().max(100).optional(),
});

// =============================================================================
// Helpers
// =============================================================================

const LOG_PREFIX = '[AudioSlice]';

/**
 * Extract Google Drive file ID from a proxy URL.
 * Expected format: .../api/storage/proxy?id=FILE_ID&provider=google_drive
 */
function extractFileIdFromProxyUrl(proxyUrl: string): string | null {
  try {
    const url = new URL(proxyUrl);
    return url.searchParams.get('id');
  } catch {
    return null;
  }
}

/**
 * Run ffmpeg to slice audio and encode as MP3.
 * Returns the output file path.
 */
function runFfmpegSlice(
  inputPath: string,
  outputPath: string,
  startSeconds: number,
  durationSeconds: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      'ffmpeg',
      [
        '-y',                         // Overwrite output
        '-ss', startSeconds.toString(),
        '-t', durationSeconds.toString(),
        '-i', inputPath,
        '-vn',                        // No video
        '-codec:a', 'libmp3lame',
        '-q:a', '2',                  // VBR quality ~190kbps
        outputPath,
      ],
      { timeout: 30_000 },
      (error, _stdout, stderr) => {
        if (error) {
          logger.error(`${LOG_PREFIX} ffmpeg failed`, {
            context: 'api.media.audio.slice',
            metadata: { error: error.message, stderr },
          });
          reject(new Error(`ffmpeg failed: ${error.message}`));
        } else {
          resolve();
        }
      },
    );
  });
}

// =============================================================================
// POST handler
// =============================================================================

export async function POST(request: NextRequest) {
  let tempDir: string | null = null;

  try {
    // 1. Authenticate
    const { user, supabase } = await requireAuthWithClient();

    // 2. Parse & validate body
    const body = await request.json();
    const parsed = sliceRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 },
      );
    }

    const { audioUrl, sourceStart, sourceEnd, label } = parsed.data;

    if (sourceEnd <= sourceStart) {
      return NextResponse.json(
        { error: 'sourceEnd must be greater than sourceStart' },
        { status: 400 },
      );
    }

    // 3. Extract GDrive file ID from proxy URL
    const fileId = extractFileIdFromProxyUrl(audioUrl);
    if (!fileId) {
      return NextResponse.json(
        { error: 'Invalid audio URL: cannot extract file ID' },
        { status: 400 },
      );
    }

    // 4. Get user's Google OAuth token
    const authToken = await getValidTokenWithLiveCheck(supabase, user.id, 'google');
    if (!authToken) {
      return NextResponse.json(
        { error: 'Google Drive access not configured or token expired. Please reconnect Google in Settings.' },
        { status: 401 },
      );
    }

    // 5. Fetch audio file from Google Drive
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token: authToken });
    const drive = google.drive({ version: 'v3', auth });

    const driveResponse = await drive.files.get(
      { fileId, alt: 'media' },
      { responseType: 'arraybuffer' },
    );

    const audioBuffer = Buffer.from(driveResponse.data as ArrayBuffer);

    // 6. Write to temp file, slice with ffmpeg, read output
    tempDir = await mkdtemp(join(tmpdir(), 'audio-slice-'));
    const inputPath = join(tempDir, 'input.audio');
    const outputPath = join(tempDir, 'output.mp3');

    await writeFile(inputPath, audioBuffer);

    const duration = sourceEnd - sourceStart;
    await runFfmpegSlice(inputPath, outputPath, sourceStart, duration);

    // 7. Read the output MP3
    const { readFile } = await import('fs/promises');
    const mp3Buffer = await readFile(outputPath);

    // 8. Build filename
    const safeLabel = label ? label.replace(/[^a-zA-Z0-9_-]/g, '_') : 'segment';
    const startStr = sourceStart.toFixed(1).replace('.', '_');
    const endStr = sourceEnd.toFixed(1).replace('.', '_');
    const fileName = `${safeLabel}_${startStr}s-${endStr}s.mp3`;

    logger.info(`${LOG_PREFIX} Segment sliced successfully`, {
      context: 'api.media.audio.slice',
      metadata: { fileId, sourceStart, sourceEnd, duration, outputSize: mp3Buffer.length },
    });

    // 9. Return MP3 as download
    return new NextResponse(mp3Buffer, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Length': mp3Buffer.length.toString(),
      },
    });
  } catch (error) {
    return handleAPIError(error, {
      routeName: 'audio-slice',
      apiPath: 'api/media/audio/slice.POST',
    });
  } finally {
    // Cleanup temp files
    if (tempDir) {
      try {
        const { rm } = await import('fs/promises');
        await rm(tempDir, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup
      }
    }
  }
}
