import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { isOfflineContentPage, isOfflineStartPage } from '@/lib/pwa/appPageMatchers';

const ORIGIN = 'https://scribomate.example';
const u = (path: string) => new URL(path, ORIGIN);

// The installed PWA always launches at manifest.start_url. Read it from the
// shipped manifest so a change there cannot silently fall out of the cache.
const manifest = JSON.parse(
  readFileSync(join(process.cwd(), 'public', 'manifest.webmanifest'), 'utf8'),
) as { start_url: string };

describe('isOfflineStartPage', () => {
  // Regression (2026-12-08): the start_url and the page it redirects a
  // signed-in user to (`/` -> `/dashboard`, src/proxy.ts) fell through to
  // Serwist's defaultCache `others` route, whose ExpirationPlugin drops entries
  // after 24 h. An installed PWA opened offline a day after its last online
  // start got the offline-fallback page instead of the app - so downloaded
  // audiobooks were unreachable.
  it('covers manifest.start_url', () => {
    expect(isOfflineStartPage(u(manifest.start_url))).toBe(true);
  });

  it('covers /dashboard, where / redirects a signed-in user', () => {
    expect(isOfflineStartPage(u('/dashboard'))).toBe(true);
  });

  it('ignores the query string of the start page', () => {
    expect(isOfflineStartPage(u('/?utm_source=homescreen'))).toBe(true);
  });

  it('does not cover other app or marketing pages', () => {
    for (const p of ['/dashboard/x', '/settings', '/pricing', '/en', '/listen', '/api/books']) {
      expect(isOfflineStartPage(u(p)), p).toBe(false);
    }
  });
});

describe('isOfflineContentPage', () => {
  it('covers the audio player and the reader', () => {
    expect(isOfflineContentPage(u('/listen'))).toBe(true);
    expect(isOfflineContentPage(u('/listen?bookId=abc'))).toBe(true);
    expect(isOfflineContentPage(u('/books/abc/read'))).toBe(true);
    expect(isOfflineContentPage(u('/books/abc/read/2'))).toBe(true);
  });

  it('does not cover other pages', () => {
    for (const p of ['/', '/dashboard', '/books/abc', '/books/abc/reader', '/listening']) {
      expect(isOfflineContentPage(u(p)), p).toBe(false);
    }
  });
});
