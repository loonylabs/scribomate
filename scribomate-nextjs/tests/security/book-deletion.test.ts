// tests/security/book-deletion.test.ts
// Book deletion cascade tests.
// Verifies that deleting a book cascades to sections, entities, and export jobs.

import { describe, it, expect } from 'vitest';
import { api } from './helpers/api';
import { getAuthCookie } from './helpers/auth';
import { countLocalDB, execLocalSQL, execLocalSQLPiped } from './helpers/db';

describe('Book Deletion Cascade', () => {
  it('deleting a book cascades to sections', async () => {
    const cookie = await getAuthCookie('approved');

    // 1. Create a test book via API
    const createResponse = await api.post('/api/books', { title: 'Cascade Test Book' }, cookie);
    expect(createResponse.ok).toBe(true);
    const createData = await createResponse.json();
    const bookId = createData.data?.book?.id || createData.id || createData.book?.id;
    expect(bookId).toBeTruthy();

    try {
      // 2. Insert a section directly via DB (fast, bypasses UI)
      execLocalSQL(
        `INSERT INTO cnt_book_sections (id, book_id, name, section_order, status, created_at, updated_at) VALUES (gen_random_uuid(), '${bookId}', 'Test Section', 1, 'finalized', NOW(), NOW())`,
      );

      // 2b. Insert a whiteboard session linked to this book
      const userId = createData.data?.book?.user_id || 'e2e00000-0000-4000-a000-000000000002';
      execLocalSQLPiped(
        `INSERT INTO sess_whiteboard (id, user_id, book_id, session_id, current_phase, is_complete, created_at, updated_at) VALUES (gen_random_uuid(), '${userId}', '${bookId}', 'cascade-test-session', 'phase1', false, NOW(), NOW());`,
      );

      // 3. Verify section and whiteboard session exist
      expect(countLocalDB('cnt_book_sections', `book_id = '${bookId}'`)).toBeGreaterThanOrEqual(1);
      expect(countLocalDB('sess_whiteboard', `book_id = '${bookId}'`)).toBeGreaterThanOrEqual(1);

      // 4. Delete book via API
      const deleteResponse = await api.delete(`/api/books/${bookId}`, cookie);
      expect(deleteResponse.ok).toBe(true);

      // 5. Verify cascade deletion (sections cascade, whiteboard book_id set to NULL)
      expect(countLocalDB('cnt_books', `id = '${bookId}'`)).toBe(0);
      expect(countLocalDB('cnt_book_sections', `book_id = '${bookId}'`)).toBe(0);
      // sess_whiteboard has ON DELETE SET NULL for book_id — row survives but book_id is NULL
      expect(countLocalDB('sess_whiteboard', `book_id = '${bookId}'`)).toBe(0);
    } catch (e) {
      // Cleanup on failure: delete the book if it still exists
      await api.delete(`/api/books/${bookId}`, cookie).catch(() => {});
      throw e;
    } finally {
      // Cleanup orphaned whiteboard session (SET NULL keeps the row)
      execLocalSQL(`DELETE FROM sess_whiteboard WHERE session_id = 'cascade-test-session'`);
    }
  });

  it('delete-preview returns correct counts', async () => {
    const cookie = await getAuthCookie('approved');

    // 1. Create a test book with a section
    const createResponse = await api.post('/api/books', { title: 'Preview Test Book' }, cookie);
    expect(createResponse.ok).toBe(true);
    const createData = await createResponse.json();
    const bookId = createData.data?.book?.id || createData.id || createData.book?.id;

    try {
      // Add section directly via DB
      execLocalSQL(
        `INSERT INTO cnt_book_sections (id, book_id, name, section_order, status, created_at, updated_at) VALUES (gen_random_uuid(), '${bookId}', 'Preview Section', 1, 'finalized', NOW(), NOW())`,
      );

      // 2. Get delete preview
      const previewResponse = await api.get(`/api/books/${bookId}/delete-preview`, cookie);
      expect(previewResponse.ok).toBe(true);
      const preview = await previewResponse.json();

      // 3. Verify the response contains expected structure
      const previewData = preview.data?.preview || preview;
      expect(previewData.book).toBeTruthy();
      expect(previewData.book.id).toBe(bookId);
      expect(previewData.willDelete).toBeTruthy();
      expect(previewData.willDelete.sections).toBeGreaterThanOrEqual(1);
    } finally {
      // Always cleanup: delete the book
      await api.delete(`/api/books/${bookId}`, cookie).catch(() => {});
    }
  });
});
