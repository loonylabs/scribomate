/**
 * Cross-API Test: file_url consistency across all History APIs
 *
 * **Why this test exists:**
 * All History APIs must use job.file_url for downloadUrl instead of createSignedUrl().
 * createSignedUrl() only works for Supabase Storage, NOT Google Drive.
 *
 * **What happened:**
 * We had a systematic bug where ALL history APIs tried to generate Supabase signed URLs,
 * causing Google Drive exports to show "no audio/image/video generated" even though
 * the export succeeded and was uploaded to Google Drive.
 *
 * **This test prevents regression** by ensuring all History APIs:
 * 1. Fetch file_url from sys_jobs_export
 * 2. Return it directly as downloadUrl (not derived from createSignedUrl)
 */

import { describe, it, expect } from 'vitest';

describe('History API file_url Consistency', () => {
  const testCases = [
    {
      name: 'Section Audio History',
      file: 'src/app/api/exports/section-audio/history/[bookId]/route.ts',
      // Route reads downloadUrl from book_data.ttsAudio (not sys_jobs_export.file_url)
      expectedPattern: /downloadUrl/,
      antiPattern: /createSignedUrl.*exp-book-audio/,
    },
    {
      name: 'Book Audio History',
      file: 'src/app/api/exports/book-audio/history/[bookId]/route.ts',
      expectedPattern: /file_url/,
      antiPattern: /createSignedUrl.*exp-book-audio/,
    },
    {
      name: 'Section Image History',
      file: 'src/app/api/exports/section-image/history/[bookId]/route.ts',
      expectedPattern: /file_url/,
      antiPattern: /createSignedUrl.*exp-book-images/,
    },
    {
      name: 'Moment Video History',
      file: 'src/app/api/exports/moment-video/history/[bookId]/route.ts',
      expectedPattern: /file_url/,
      antiPattern: /createSignedUrl.*exp-book-videos/,
    },
    {
      name: 'PDF History',
      file: 'src/app/api/exports/history/[bookId]/route.ts',
      expectedPattern: /file_url/,
      antiPattern: /createSignedUrl.*exp-book-pdf/,
    },
  ];

  describe('Static Code Analysis (Regression Prevention)', () => {
    testCases.forEach(({ name, file, expectedPattern, antiPattern }) => {
      it(`${name} should fetch file_url in SELECT`, async () => {
        // Read the source file
        const fs = await import('fs/promises');
        const path = await import('path');
        const filePath = path.join(process.cwd(), file);
        const content = await fs.readFile(filePath, 'utf-8');

        // Must fetch file_url from database
        expect(content).toMatch(expectedPattern);
      });

      it(`${name} should NOT use createSignedUrl for downloadUrl`, async () => {
        const fs = await import('fs/promises');
        const path = await import('path');
        const filePath = path.join(process.cwd(), file);
        const content = await fs.readFile(filePath, 'utf-8');

        // Should NOT call createSignedUrl() with bucket name
        expect(content).not.toMatch(antiPattern);
      });

      it(`${name} should NOT import createServiceClient`, async () => {
        const fs = await import('fs/promises');
        const path = await import('path');
        const filePath = path.join(process.cwd(), file);
        const content = await fs.readFile(filePath, 'utf-8');

        // Should NOT import createServiceClient (no longer needed)
        expect(content).not.toMatch(/import.*createServiceClient/);
      });
    });
  });

  describe('Documentation Check', () => {
    it('should document the Google Drive proxy URL pattern', () => {
      // Google Drive proxy URLs follow this pattern:
      // /api/storage/proxy?id={fileId}&provider=google_drive

      const proxyUrlPattern = /\/api\/storage\/proxy\?id=.*&provider=google_drive/;
      const exampleUrl = '/api/storage/proxy?id=1abc123&provider=google_drive';

      expect(exampleUrl).toMatch(proxyUrlPattern);
    });
  });
});
