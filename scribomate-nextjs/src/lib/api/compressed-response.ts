/**
 * Gzip-compressed JSON response helper.
 *
 * Workaround for Next.js 16's built-in `compress: true` not engaging on
 * authenticated App-Router route-handler responses when a custom proxy.ts is
 * present (as it is here). The compression-middleware in `router-server.js`
 * wraps `res.write()`/`res.end()` once, but the App-Router streaming pipeline
 * for authenticated routes bypasses that wrapper — observable via response
 * headers: unauth responses go through `compress()` (Vary: Accept-Encoding,
 * Content-Encoding: gzip), authenticated responses do not (Vary: rsc,
 * next-router-state-tree, ..., no Content-Encoding).
 *
 * This helper opts a route into gzip explicitly. Use it on routes that
 * regularly return large JSON payloads (≥ 1 KB).
 *
 * Threshold (1024 B) matches the default in the `compression` npm package —
 * bodies smaller than that don't compress meaningfully and the gzip header
 * overhead can make the wire payload larger.
 *
 * @example
 *   import { gzippedJSON } from '@/lib/api/compressed-response';
 *   export async function GET(request: NextRequest) {
 *     const data = await fetchSomething();
 *     return gzippedJSON(request, { success: true, data });
 *   }
 */

import { gzipSync } from 'zlib';
import { NextRequest, NextResponse } from 'next/server';

const COMPRESSION_THRESHOLD_BYTES = 1024;

export function gzippedJSON<T>(
  request: NextRequest,
  body: T,
  init?: ResponseInit
): Response {
  const accept = request.headers.get('accept-encoding') || '';
  const json = JSON.stringify(body);

  if (json.length < COMPRESSION_THRESHOLD_BYTES || !accept.includes('gzip')) {
    return NextResponse.json(body, init);
  }

  const compressed = gzipSync(Buffer.from(json));

  const headers = new Headers(init?.headers || {});
  headers.set('content-type', 'application/json');
  headers.set('content-encoding', 'gzip');
  const existingVary = headers.get('vary');
  headers.set('vary', existingVary ? `${existingVary}, Accept-Encoding` : 'Accept-Encoding');

  return new Response(compressed, {
    ...init,
    headers,
  });
}
