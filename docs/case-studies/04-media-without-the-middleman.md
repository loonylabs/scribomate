# 4. Media without the middleman

| | |
|---|---|
| **Area** | File storage in the user's Google Drive, hosting egress, auth boundaries |
| **When** | February 2026 (Drive storage) and 18–25 April 2026 (the refactor described here) |
| **Code** | [`buildMediaRef.ts`](../../scribomate-nextjs/src/lib/services/exports/buildMediaRef.ts), [`buildDownloadUrl.ts`](../../scribomate-nextjs/src/lib/services/exports/buildDownloadUrl.ts), [`useGDriveMedia.ts`](../../scribomate-nextjs/src/lib/hooks/media/useGDriveMedia.ts), [`internalProxyUrl.ts`](../../scribomate-nextjs/src/lib/storage/internalProxyUrl.ts), [`/api/storage/internal-proxy`](../../scribomate-nextjs/src/app/api/storage/internal-proxy/route.ts), [`/api/auth/gdrive-token`](../../scribomate-nextjs/src/app/api/auth/gdrive-token/route.ts), [`cachePolicy.config.ts`](../../scribomate-nextjs/src/lib/storage/cachePolicy.config.ts), [`eslint.config.mjs`](../../scribomate-nextjs/eslint.config.mjs) |
| **Tests** | [`tests/api/storage/internal-proxy.test.ts`](../../scribomate-nextjs/tests/api/storage/internal-proxy.test.ts), [`tests/unit/proxy/isPublicRoute.test.ts`](../../scribomate-nextjs/tests/unit/proxy/isPublicRoute.test.ts), [`cronRoutesReachable.test.ts`](../../scribomate-nextjs/tests/unit/proxy/cronRoutesReachable.test.ts) |
| **Reference** | [`docs/STORAGE-ARCHITECTURE.md`](../../scribomate-nextjs/docs/STORAGE-ARCHITECTURE.md) |

## Context

Since February 2026, every file a user generates (illustrations, chapter audio, full audiobooks, PDFs,
videos) is stored in that user's own Google Drive. The app holds an encrypted refresh token with the
narrow `drive.file` scope, so it can only see files it created itself. The user owns the data; the
platform does not pay for storing it.

In the first version, the browser got every file through a server route, `/api/storage/proxy`: the
server fetched the file from Drive with the stored token and passed it on. A cleanup in mid-April 2026
had consolidated URL creation into one builder, `buildFileUrl(job, intent)`, with three intents: stream,
view and download.

## Problem

Storage had moved to the user, but the traffic had not. Every image on screen, every minute of
audiobook and every video preview passed through the app server twice, in from Google and out to the
browser, and the host bills outbound traffic. Audio and video are the largest files the product makes
and the ones users replay most. The proxy also kept whole files in an in-memory cache, which added to the
server's memory use.

## Investigation

The fix started from who actually needs a file, not from what kind of file it is:

| Consumer | Needs | Path that keeps bytes off the server |
|---|---|---|
| `<img>`, `<audio>`, `<video>` in the browser | bytes, repeatedly | the browser fetches from the Drive API with the user's own access token |
| The user's "save as" | one download | Google's direct download URL; the user's Google session authenticates it |
| Server-side processing (merging chapter audio into an audiobook, images for PDFs, video rendering) | bytes on the server | stays on the server, behind a secret |

The trade-off was accepted explicitly: a browser that is not signed in to Google (incognito, for
example) sees Google's login page on "save as". The alternative was paying egress on every download.

The first implementation (23 April) migrated the visible consumers and deliberately deferred some older
list routes, on the bet that they would not matter in practice. A browser test of the branch with the
network tab open lost the bet: about six raw `<img>` tags still pointed at the proxy, and starting the
timeline player fired twelve proxy requests, because several history and media-list routes still returned
proxy URLs. The next day's commit migrated the remaining routes (about twenty) and deleted the old
builder outright.

## Fix

- **Short-lived token for the browser.** `GET /api/auth/gdrive-token` hands an authenticated user a
  current access token; a module-level singleton caches it and de-duplicates concurrent requests.
- **Typed media references instead of URLs.** Routes return a `MediaRef`
  (`{ kind: 'gdrive', fileId, mimeType, cachePolicy }`). `useGDriveMedia` fetches the bytes directly from
  the Drive API, keeps them in a blob cache and hands out a `blob:` URL; `<GDriveImage>`,
  `<GDriveAudio>` and `<GDriveVideo>` wrap it.
- **Three builders with one job each.** `buildMediaRef` for display, `buildDownloadUrl` for save-as,
  `fetchInternalProxy` for the server. `buildFileUrl`, the intent enum and the adapter's stream and view
  methods were deleted, so nothing can fall back to the old path.
- **The proxy became server-only.** Renamed to `/api/storage/internal-proxy`, its session-based access
  removed. It accepts either an `X-Internal-Proxy-Secret` header, compared in constant time, or a signed
  query token for the video renderer, which loads URLs it cannot attach headers to. A missing secret in
  production is an error at the call site, not a silent open door.
- **Cache policy per export type** is a map typed with `satisfies Record<ExportType, CachePolicy>`; a new
  export type without a policy does not compile.

After the refactor, the only file traffic left on the server is the unavoidable upload of a
server-rendered video to Drive.

## Guard that keeps it fixed

- **Lint.** An ESLint rule flags every `<img src={…}>` with a dynamic source and points to
  `<GDriveImage>`. The legitimate exceptions (signed Supabase URLs for app-owned assets, `data:` URIs,
  the component itself) carry an inline disable comment with the reason.
- **The auth boundary is tested**: no credential → 403, wrong secret → 403, secret not configured → 500,
  valid header → 200, valid signed token → 200, token for another file → 403.
- **The route is reachable.** The rename caused one regression the next day: the new path was missing
  from the proxy's public-route list, so the video renderer, which has no user session, got a 401 from
  `src/proxy.ts` before the route's own check could run. The same failure class came back months later
  with a cron route, and since then unit tests assert that every self-authenticating route is on the list.

## Lesson

Separate data paths by consumer, not by file type, and give each path its own function so that the
wrong one cannot be chosen by passing a different flag. Verify a traffic change in the network tab
rather than in code review: the deferred-scope bet looked safe in the diff and failed in the first real
session. And when a route moves behind its own authentication, update the allowlist in front of it in
the same change.
