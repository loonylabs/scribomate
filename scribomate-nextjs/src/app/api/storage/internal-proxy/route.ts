/**
 * Internal Storage Proxy Route (server-only)
 *
 * Streams files from Google Drive (or Supabase) **for server-internal
 * callers only** — MP4 render, full-book-audio merge, and any future
 * server-side Remotion/worker pipeline.
 *
 * **Not reachable from user-facing browser code.** Every request must
 * authenticate via one of two paths:
 *
 *   1. `X-Internal-Proxy-Secret` header — `crypto.timingSafeEqual` compare
 *      against `process.env.INTERNAL_PROXY_SECRET`. Preferred for
 *      server-to-server / Puppeteer `setExtraHTTPHeaders` contexts.
 *
 *   2. `spt` query param — per-fileId signed token minted by
 *      `generateStorageProxyToken(fileId)`. The only option for URLs
 *      embedded in Remotion compositions (`<img>`, `<video>`, `<audio>`
 *      can't set headers from within the composition HTML).
 *
 * Requests without either credential return `403 Forbidden`. The old
 * session-based fallback is gone — a client-side `<audio src="/api/storage/internal-proxy?…">`
 * cannot satisfy either check and therefore cannot generate Railway egress.
 *
 * Path history: this route used to live at `/api/storage/proxy`. The rename
 * is a deliberate hygiene signal — grep for the path in client code is a
 * canary for accidental regressions.
 *
 * Query Params:
 * - `id`: GDrive fileId (or Supabase bucket/path for `provider=supabase`)
 * - `provider`: `'google_drive'` | `'supabase'`
 * - `spt`: optional signed token (second auth path)
 */

import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import type { Database } from '@/lib/supabase/database.types';
import { google } from 'googleapis';
import { logger } from '@/lib/logging';
import {
  getValidToken,
  refreshUserTokens,
  OAuthRefreshError,
  type OAuthProvider,
} from '@/lib/services/oauth/oauthTokenStorage.service';
import { verifyStorageProxyToken } from '@/lib/auth/storageProxyToken';
import { cacheControlForExportType } from '@/lib/storage/cachePolicy.config';
import type { ExportType } from '@/lib/config/exports.config';
import { getCachedFile, setCachedFile } from '@/lib/storage/internalProxyFileCache';

// ============================================
// IN-MEMORY FILE CACHE
// ============================================
// Caches Google Drive file buffers to avoid repeated downloads during
// Remotion's multi-tab rendering (8 parallel browser tabs per render).

// FILE_CACHE + get/setCachedFile now live in
// `@/lib/storage/internalProxyFileCache` (a time-based TTL sweep + a `.size`
// getter need a module that isn't a Next.js route file).

function getCacheControlHeader(exportType: string, _mimeType: string): string {
  try {
    return cacheControlForExportType(exportType as ExportType);
  } catch {
    return 'public, max-age=3600';
  }
}

// ============================================
// AUTH
// ============================================

type AuthOk = { ok: true };
type AuthFail = { ok: false; response: NextResponse };

function checkAuth(request: NextRequest, fileId: string): AuthOk | AuthFail {
  // Path 1: X-Internal-Proxy-Secret header (server-to-server, Puppeteer).
  // Only relevant when the caller actually sent the header — embedded URLs
  // in Remotion compositions can't set headers, so they fall through to spt.
  // INTERNAL_PROXY_SECRET is only required for this path; misconfig surfaces
  // here without taking down the spt-token path.
  const headerSecret = request.headers.get('x-internal-proxy-secret');
  if (headerSecret) {
    const expectedSecret = process.env.INTERNAL_PROXY_SECRET;
    if (!expectedSecret) {
      logger.error('[InternalProxy] Header auth attempted but INTERNAL_PROXY_SECRET not configured', {
        context: 'InternalProxy.checkAuth',
      });
      return {
        ok: false,
        response: new NextResponse('Internal misconfiguration', { status: 500 }),
      };
    }
    try {
      const a = Buffer.from(headerSecret);
      const b = Buffer.from(expectedSecret);
      if (a.length === b.length && timingSafeEqual(a, b)) {
        return { ok: true };
      }
    } catch {
      // Fall through to spt check / 403
    }
  }

  // Path 2: spt query param (for URLs embedded in Remotion compositions —
  // `<img>`/`<video>`/`<audio>` can't set headers but can carry a query token).
  // Token is HMAC-signed with SUPABASE_SERVICE_ROLE_KEY, so this path stays
  // available even when INTERNAL_PROXY_SECRET is missing.
  const spt = new URL(request.url).searchParams.get('spt');
  if (spt && verifyStorageProxyToken(fileId, spt)) {
    return { ok: true };
  }

  return {
    ok: false,
    response: new NextResponse('Forbidden', { status: 403 }),
  };
}

// ============================================
// GDRIVE STREAMING
// ============================================

async function handleGoogleDriveProxy(
  req: NextRequest,
  fileId: string,
  userId: string,
  supabase: any,
): Promise<NextResponse> {
  // Look up job by original storage ref, then by masteredFileId as fallback.
  let jobs: Array<{ id: string; metadata: unknown; export_type: string; file_url: string | null }> | null = null;
  {
    const { data: byOriginal, error: e1 } = await supabase
      .from('sys_jobs_export')
      .select('id, metadata, export_type, file_url')
      .eq('user_id', userId)
      .filter('metadata->storage->>id', 'eq', fileId)
      .limit(1);

    if (!e1 && byOriginal?.length) {
      jobs = byOriginal;
    } else {
      const { data: byMastered, error: e2 } = await supabase
        .from('sys_jobs_export')
        .select('id, metadata, export_type, file_url')
        .eq('user_id', userId)
        .filter('metadata->>masteredFileId', 'eq', fileId)
        .limit(1);

      if (!e2 && byMastered?.length) jobs = byMastered;
    }
  }

  if (!jobs || jobs.length === 0) {
    logger.warn('[InternalProxy] Job not found for fileId', {
      context: 'InternalProxy',
      metadata: { fileId, userId },
    });
    return new NextResponse('File not found', { status: 404 });
  }

  const job = jobs[0];

  // Soft-delete guard
  const jobMeta = job.metadata as Record<string, any> | null;
  if (jobMeta?.deleted) {
    return new NextResponse('File has been deleted', { status: 410 });
  }

  const provider: OAuthProvider = 'google';
  let authToken = await getValidToken(supabase, userId, provider);

  if (!authToken) {
    logger.warn('[InternalProxy] No valid OAuth token', {
      context: 'InternalProxy',
      metadata: { jobId: job.id, fileId, userId, provider },
    });
    return NextResponse.json(
      {
        error: 'Unauthorized',
        code: 'OAUTH_PROVIDER_RECONNECT_REQUIRED',
        provider,
        message: 'Google Drive access not configured or expired.',
      },
      { status: 401 },
    );
  }

  const streamGoogleDriveFile = async (token: string): Promise<NextResponse> => {
    let fileBuffer: Buffer;
    let mimeType: string;

    const cached = getCachedFile(fileId);
    if (cached) {
      fileBuffer = cached.buffer;
      mimeType = cached.mimeType;
    } else {
      const auth = new google.auth.OAuth2();
      auth.setCredentials({ access_token: token });
      const drive = google.drive({ version: 'v3', auth });

      const fileMetadata = await drive.files.get({
        fileId,
        fields: 'mimeType, name, size',
      });
      mimeType = fileMetadata.data.mimeType || 'application/octet-stream';

      const response = await drive.files.get(
        { fileId, alt: 'media' },
        { responseType: 'arraybuffer' },
      );
      fileBuffer = Buffer.from(response.data as ArrayBuffer);
      setCachedFile(fileId, fileBuffer, mimeType);
    }

    const totalSize = fileBuffer.length;
    const cacheControl = getCacheControlHeader(job.export_type, mimeType);
    const rangeHeader = req.headers.get('range');

    if (rangeHeader && totalSize > 0) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? parseInt(match[2], 10) : totalSize - 1;
        const contentLength = end - start + 1;

        const headers = new Headers();
        headers.set('Content-Type', mimeType);
        headers.set('Content-Length', String(contentLength));
        headers.set('Content-Range', `bytes ${start}-${end}/${totalSize}`);
        headers.set('Accept-Ranges', 'bytes');
        headers.set('Cache-Control', cacheControl);

        return new NextResponse(new Uint8Array(fileBuffer.subarray(start, end + 1)), {
          headers,
          status: 206,
        });
      }
    }

    const headers = new Headers();
    headers.set('Content-Type', mimeType);
    headers.set('Content-Length', String(totalSize));
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', cacheControl);

    return new NextResponse(new Uint8Array(fileBuffer), { headers, status: 200 });
  };

  try {
    return await streamGoogleDriveFile(authToken);
  } catch (error: any) {
    const isOAuthRefreshError =
      error?.name === 'OAuthRefreshError' || error instanceof OAuthRefreshError;

    if (isOAuthRefreshError) {
      if (typeof error.isPermanent === 'function' ? error.isPermanent() : true) {
        logger.error('[InternalProxy] Permanent OAuth refresh failure', {
          context: 'InternalProxy',
          metadata: { userId, provider, code: error.code },
        });
        return NextResponse.json(
          {
            error: 'Unauthorized',
            code: 'OAUTH_PROVIDER_RECONNECT_REQUIRED',
            provider: error.provider || 'google',
            message: 'Google Drive connection has expired.',
          },
          { status: 401 },
        );
      }
    }

    if (error.code === 401 || error.status === 401) {
      logger.warn('[InternalProxy] Token expired, attempting refresh', {
        context: 'InternalProxy',
        metadata: { fileId, userId, provider },
      });

      try {
        const refreshedToken = await refreshUserTokens(supabase, userId, provider);
        if (!refreshedToken) {
          return NextResponse.json(
            {
              error: 'Unauthorized',
              code: 'OAUTH_PROVIDER_RECONNECT_REQUIRED',
              provider,
              message: 'Token refresh failed.',
            },
            { status: 401 },
          );
        }
        return await streamGoogleDriveFile(refreshedToken);
      } catch (refreshError: any) {
        if (refreshError.code === 401 || refreshError.status === 401) {
          return NextResponse.json(
            {
              error: 'Unauthorized',
              code: 'OAUTH_PROVIDER_RECONNECT_REQUIRED',
              provider,
              message: 'Token expired.',
            },
            { status: 401 },
          );
        }
        logger.error('[InternalProxy] Stream failed after refresh', {
          context: 'InternalProxy',
          metadata: { fileId },
          error: String(refreshError),
        });
        return new NextResponse('Failed to stream file', { status: 500 });
      }
    }

    if (error.code === 404) {
      return new NextResponse('File not found', { status: 404 });
    }

    logger.error('[InternalProxy] GDrive stream failed', {
      context: 'InternalProxy',
      metadata: { fileId },
      error: String(error),
    });
    return new NextResponse('Failed to stream file', { status: 500 });
  }
}

async function handleSupabaseProxy(
  storagePath: string,
  supabase: any,
): Promise<NextResponse> {
  try {
    const [bucket, ...pathParts] = storagePath.split('/');
    const path = pathParts.join('/');
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, 3600);

    if (error || !data) {
      return new NextResponse('File not found', { status: 404 });
    }
    return NextResponse.redirect(data.signedUrl, 302);
  } catch (error) {
    logger.error('[InternalProxy] Supabase proxy failed', {
      context: 'InternalProxy',
      metadata: { storagePath },
      error: String(error),
    });
    return new NextResponse('Failed to generate signed URL', { status: 500 });
  }
}

// ============================================
// CORS (for Remotion's multi-port bundle serving)
// ============================================

function buildCorsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get('origin');
  if (!origin) return {};
  const isLocalOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (!isLocalOrigin) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Range, X-Internal-Proxy-Secret',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Content-Type',
  };
}

export async function OPTIONS(req: NextRequest) {
  const corsHeaders = buildCorsHeaders(req);
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

// ============================================
// GET
// ============================================

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const fileId = searchParams.get('id');
  const provider = searchParams.get('provider');

  if (!fileId || !provider) {
    return new NextResponse('Missing id or provider parameter', { status: 400 });
  }

  // Auth — server-side-only
  const auth = checkAuth(req, fileId);
  if (!auth.ok) return auth.response;

  // UserId comes from the job metadata (service-role client) — neither of the
  // server-internal auth paths carries a user session.
  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  // Look up userId by original storage ref, then by masteredFileId as fallback
  // (mastered files are not in metadata->storage->>id — they use the flat field).
  let resolvedUserId: string | null = null;
  {
    const { data: byOriginal } = await supabase
      .from('sys_jobs_export')
      .select('user_id')
      .filter('metadata->storage->>id', 'eq', fileId)
      .limit(1);

    if (byOriginal?.length) {
      resolvedUserId = byOriginal[0].user_id;
    } else {
      const { data: byMastered } = await supabase
        .from('sys_jobs_export')
        .select('user_id')
        .filter('metadata->>masteredFileId', 'eq', fileId)
        .limit(1);

      if (byMastered?.length) resolvedUserId = byMastered[0].user_id;
    }
  }

  if (!resolvedUserId) {
    logger.warn('[InternalProxy] File not found', {
      context: 'InternalProxy',
      metadata: { fileId },
    });
    return new NextResponse('File not found', { status: 404 });
  }

  const userId = resolvedUserId;
  const corsHeaders = buildCorsHeaders(req);
  const applyCors = (response: NextResponse): NextResponse => {
    for (const [k, v] of Object.entries(corsHeaders)) response.headers.set(k, v);
    return response;
  };

  try {
    if (provider === 'google_drive') {
      return applyCors(await handleGoogleDriveProxy(req, fileId, userId, supabase));
    }
    if (provider === 'supabase') {
      return applyCors(await handleSupabaseProxy(fileId, supabase));
    }
    return applyCors(new NextResponse('Unknown provider', { status: 400 }));
  } catch (error) {
    logger.error('[InternalProxy] Route error', {
      context: 'InternalProxy',
      metadata: { fileId, provider },
      error: String(error),
    });
    return applyCors(new NextResponse('Internal server error', { status: 500 }));
  }
}
