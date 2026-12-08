/**
 * Pure URL predicates for the Service Worker's long-lived app-page caching
 * (src/sw.ts). Extracted so they are unit-testable without a Service Worker
 * runtime, like storageMatchers.ts. sw.ts adds the same-origin and
 * `destination === 'document'` checks around them.
 */

/**
 * Where the installed PWA launches: `manifest.start_url` (`/`) and the page
 * `/` redirects a signed-in user to (`/dashboard`, src/proxy.ts). Without a
 * long-lived route these fall through to Serwist's defaultCache `others`
 * route, which expires entries after 24 h - and an offline launch a day later
 * then lands on the offline-fallback page instead of the app.
 */
export function isOfflineStartPage(url: URL): boolean {
  return url.pathname === '/' || url.pathname === '/dashboard';
}

/**
 * Content pages a user opens for a downloaded or read book: the audio player
 * (`/listen?bookId=…`) and the reader (`/books/[bookId]/read`).
 */
export function isOfflineContentPage(url: URL): boolean {
  return url.pathname === '/listen' || /^\/books\/[^/]+\/read(\/|$)/.test(url.pathname);
}
