/**
 * GET /api/debug/memory — server memory observability (secret-gated).
 *
 * Purpose: track RAM growth over time to diagnose/verify leak fixes. The key
 * signal is `external`/`arrayBuffers` (off-heap Buffers, e.g. the internal-proxy
 * file cache) vs. `heapUsed` (JS strings/base64) — reported separately.
 *
 * SECURITY — this endpoint returns ONLY aggregated numbers. It MUST NEVER return
 * a heap snapshot or any cache/buffer contents: the V8 heap holds plaintext
 * OAuth tokens, SUPABASE_SERVICE_ROLE_KEY, INTERNAL_PROXY_SECRET and user PII, so
 * exposing it over HTTP would be full data exfiltration. A real heap snapshot is
 * taken only from a shell inside the running container → `v8.writeHeapSnapshot('/tmp/…')` to disk.
 *
 * Auth: Bearer `DEBUG_METRICS_SECRET`, constant-time compared. Fail-closed when
 * the secret is unset. Registered in src/proxy.ts PUBLIC_ROUTES (self-auth) but
 * deliberately NOT rate-limit-excluded.
 */

import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import v8 from 'v8';
import { getFileCacheSize } from '@/lib/storage/internalProxyFileCache';
import { getImageCacheSize } from '@/lib/tti/referenceImageLoader';
import { getStyleRefCacheSize } from '@/lib/tti/styleReferenceLoader';
import { getFolderCacheSize } from '@/lib/storage/gdrive-folder-manager';
import { getRateLimitStats } from '@/lib/rate-limit';

export const runtime = 'nodejs'; // v8 + process.memoryUsage need the Node runtime
export const dynamic = 'force-dynamic';

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.DEBUG_METRICS_SECRET;
  if (!secret) return false; // fail-closed: no secret configured → no access

  const header = request.headers.get('authorization');
  const provided = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!provided) return false;

  try {
    const a = Buffer.from(provided);
    const b = Buffer.from(secret);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

const toMB = (bytes: number) => Math.round((bytes / 1048576) * 10) / 10;

export function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const mem = process.memoryUsage();
  const heap = v8.getHeapStatistics();

  return NextResponse.json(
    {
      uptimeSeconds: Math.round(process.uptime()),
      memoryMB: {
        rss: toMB(mem.rss),
        heapTotal: toMB(mem.heapTotal),
        heapUsed: toMB(mem.heapUsed),
        external: toMB(mem.external),
        arrayBuffers: toMB(mem.arrayBuffers),
      },
      heapStatsMB: {
        heapSizeLimit: toMB(heap.heap_size_limit),
        totalHeapSize: toMB(heap.total_heap_size),
        usedHeapSize: toMB(heap.used_heap_size),
      },
      cacheSizes: {
        internalProxyFileCache: getFileCacheSize(),
        referenceImageCache: getImageCacheSize(),
        styleRefCache: getStyleRefCacheSize(),
        gdriveFolderCache: getFolderCacheSize(),
        rateLimit: getRateLimitStats(),
      },
      timestamp: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
