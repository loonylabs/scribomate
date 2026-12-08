// tests/security/rls-isolation.test.ts
// RLS (Row Level Security) data isolation tests between users.
// Verifies that User A cannot see or access User B's data.

import { describe, it, expect } from 'vitest';
import { api } from './helpers/api';
import { getAuthCookie, TEST_BOOKS } from './helpers/auth';
import { countLocalDB } from './helpers/db';
import { TEST_USERS } from './helpers/auth';

// ---------------------------------------------------------------------------
// API Isolation: GET /api/books
// ---------------------------------------------------------------------------
describe('RLS: Book Isolation via API', () => {
  it('GET /api/books returns only admin own books', async () => {
    const cookie = await getAuthCookie('admin');
    const response = await api.get('/api/books', cookie);
    expect(response.status).toBe(200);

    const json = await response.json();
    const books = json.data;
    expect(Array.isArray(books)).toBe(true);

    // All returned books should belong to admin user
    for (const book of books) {
      if (book.id === TEST_BOOKS.approvedBook) {
        throw new Error('Admin API returned approved user book — RLS violation!');
      }
    }

    // Admin's book should be in the list
    const adminBookInList = books.some((b: { id: string }) => b.id === TEST_BOOKS.adminBook);
    expect(adminBookInList).toBe(true);
  });

  it('GET /api/books returns only approved user own books', async () => {
    const cookie = await getAuthCookie('approved');
    const response = await api.get('/api/books', cookie);
    expect(response.status).toBe(200);

    const json = await response.json();
    const books = json.data;
    expect(Array.isArray(books)).toBe(true);

    // Approved user's book should be in the list
    const approvedBookInList = books.some(
      (b: { id: string }) => b.id === TEST_BOOKS.approvedBook,
    );
    expect(approvedBookInList).toBe(true);

    // Admin's book should NOT be in the list
    const adminBookInList = books.some((b: { id: string }) => b.id === TEST_BOOKS.adminBook);
    expect(adminBookInList).toBe(false);
  });

  it('GET /api/books/[otherUserBookId] returns 404 (approved → admin book)', async () => {
    const cookie = await getAuthCookie('approved');
    const response = await api.get(`/api/books/${TEST_BOOKS.adminBook}`, cookie);
    // RLS should make the book invisible → 404
    expect(response.status).toBe(404);
  });

  it('GET /api/books/[otherUserBookId] returns 404 (admin → approved book)', async () => {
    const cookie = await getAuthCookie('admin');
    const response = await api.get(`/api/books/${TEST_BOOKS.approvedBook}`, cookie);
    expect(response.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// DB Verification: RLS actually filters rows
// ---------------------------------------------------------------------------
describe('RLS: DB-Level Verification', () => {
  it('direct DB shows all E2E books (bypasses RLS)', () => {
    const totalBooks = countLocalDB(
      'cnt_books',
      `user_id IN ('${TEST_USERS.admin.id}','${TEST_USERS.approved.id}')`,
    );
    expect(totalBooks).toBeGreaterThanOrEqual(2);
  });
});
