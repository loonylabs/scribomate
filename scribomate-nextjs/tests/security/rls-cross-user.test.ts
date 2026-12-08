// tests/security/rls-cross-user.test.ts
// Cross-user RLS isolation tests for series, worlds, collections, sections.
// Creates entities as admin, verifies approved user cannot read/write them.
// Also tests reverse direction (admin cannot access approved user's resources).
//
// DELETE handlers now return 404 when RLS filters the entity (pre-check
// verifies existence before deletion).

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { api } from './helpers/api';
import { getAuthCookie, TEST_BOOKS } from './helpers/auth';

// ---------------------------------------------------------------------------
// Seed section IDs (from supabase/seed.sql)
// ---------------------------------------------------------------------------
const ADMIN_SECTION = 'e2e00000-0000-4000-c001-000000000001';
const APPROVED_SECTION = 'e2e00000-0000-4000-c001-000000000002';

// ---------------------------------------------------------------------------
// Dynamic entity IDs — created in beforeAll, cleaned up in afterAll
// ---------------------------------------------------------------------------
let adminSeriesId: string | null = null;
let adminWorldId: string | null = null;
let adminCollectionId: string | null = null;
let adminCookie: string;
let approvedCookie: string;

// ---------------------------------------------------------------------------
// Setup: create entities as admin
// ---------------------------------------------------------------------------
beforeAll(async () => {
  adminCookie = await getAuthCookie('admin');
  approvedCookie = await getAuthCookie('approved');

  // Create a series as admin
  const seriesRes = await api.post(
    '/api/series',
    { title: 'RLS Test Series', description: 'Cross-user isolation test' },
    adminCookie,
  );
  if (seriesRes.status === 201 || seriesRes.status === 200) {
    const json = await seriesRes.json();
    adminSeriesId = json.series?.id ?? null;
  }

  // Create a world as admin
  const worldRes = await api.post(
    '/api/worlds',
    { name: 'RLS Test World' },
    adminCookie,
  );
  if (worldRes.status === 201 || worldRes.status === 200) {
    const json = await worldRes.json();
    adminWorldId = json.world?.id ?? null;
  }

  // Create a collection as admin
  const collectionRes = await api.post(
    '/api/collections',
    { title: 'RLS Test Collection', description: 'Cross-user isolation test' },
    adminCookie,
  );
  if (collectionRes.status === 201 || collectionRes.status === 200) {
    const json = await collectionRes.json();
    adminCollectionId = json.collection?.id ?? null;
  }
});

// ---------------------------------------------------------------------------
// Cleanup: delete created entities as admin
// ---------------------------------------------------------------------------
afterAll(async () => {
  if (adminSeriesId) {
    await api.delete(`/api/series/${adminSeriesId}`, adminCookie);
  }
  if (adminWorldId) {
    await api.delete(`/api/worlds/${adminWorldId}`, adminCookie);
  }
  if (adminCollectionId) {
    await api.delete(`/api/collections/${adminCollectionId}`, adminCookie);
  }
});

// ---------------------------------------------------------------------------
// Cross-user READ: approved user cannot see admin's entities
// ---------------------------------------------------------------------------
describe('RLS Cross-User: Approved → Admin Entities (READ)', () => {
  it('approved → GET /api/series/{adminSeries} → 404', async () => {
    if (!adminSeriesId) return; // skip if setup failed
    const res = await api.get(`/api/series/${adminSeriesId}`, approvedCookie);
    expect(res.status).toBe(404);
  });

  it('approved → GET /api/worlds/{adminWorld} → 404', async () => {
    if (!adminWorldId) return;
    const res = await api.get(`/api/worlds/${adminWorldId}`, approvedCookie);
    expect(res.status).toBe(404);
  });

  it('approved → GET /api/collections/{adminCollection} → 404', async () => {
    if (!adminCollectionId) return;
    const res = await api.get(
      `/api/collections/${adminCollectionId}`,
      approvedCookie,
    );
    expect(res.status).toBe(404);
  });

  it('approved → GET /api/books/{adminBook} → 404', async () => {
    const res = await api.get(
      `/api/books/${TEST_BOOKS.adminBook}`,
      approvedCookie,
    );
    expect(res.status).toBe(404);
  });

  it('approved → GET /api/books/sections/{adminSection} → 404', async () => {
    const res = await api.get(
      `/api/books/sections/${ADMIN_SECTION}`,
      approvedCookie,
    );
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Cross-user WRITE: approved user cannot modify/delete admin's entities
// DELETE handlers return 404 (pre-check verifies entity exists via RLS).
// ---------------------------------------------------------------------------
describe('RLS Cross-User: Approved → Admin Entities (WRITE)', () => {
  it('approved → DELETE /api/books/{adminBook} → 404', async () => {
    const res = await api.delete(`/api/books/${TEST_BOOKS.adminBook}`, approvedCookie);
    expect(res.status).toBe(404);

    // Verify book still exists for admin
    const verify = await api.get(
      `/api/books/${TEST_BOOKS.adminBook}`,
      adminCookie,
    );
    expect(verify.status).toBe(200);
  });

  it('approved → PATCH /api/books/sections/{adminSection} → 404', async () => {
    const res = await api.patch(
      `/api/books/sections/${ADMIN_SECTION}`,
      { content: 'hacked content' },
      approvedCookie,
    );
    expect(res.status).toBe(404);
  });

  it('approved → DELETE /api/series/{adminSeries} → 404', async () => {
    if (!adminSeriesId) return;
    const res = await api.delete(`/api/series/${adminSeriesId}`, approvedCookie);
    expect(res.status).toBe(404);

    // Verify series still exists for admin
    const verify = await api.get(
      `/api/series/${adminSeriesId}`,
      adminCookie,
    );
    expect(verify.status).toBe(200);
  });

  it('approved → DELETE /api/worlds/{adminWorld} → 404', async () => {
    if (!adminWorldId) return;
    const res = await api.delete(`/api/worlds/${adminWorldId}`, approvedCookie);
    expect(res.status).toBe(404);

    const verify = await api.get(
      `/api/worlds/${adminWorldId}`,
      adminCookie,
    );
    expect(verify.status).toBe(200);
  });

  it('approved → DELETE /api/collections/{adminCollection} → 404', async () => {
    if (!adminCollectionId) return;
    const res = await api.delete(
      `/api/collections/${adminCollectionId}`,
      approvedCookie,
    );
    expect(res.status).toBe(404);

    const verify = await api.get(
      `/api/collections/${adminCollectionId}`,
      adminCookie,
    );
    expect(verify.status).toBe(200);
  });

  it('approved → PUT /api/series/{adminSeries} → 404', async () => {
    if (!adminSeriesId) return;
    const res = await api.put(
      `/api/series/${adminSeriesId}`,
      { title: 'Hacked Title' },
      approvedCookie,
    );
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Reverse direction: admin cannot access approved user's resources
// ---------------------------------------------------------------------------
describe('RLS Cross-User: Admin → Approved Entities', () => {
  it('admin → GET /api/books/{approvedBook} → 404', async () => {
    const res = await api.get(
      `/api/books/${TEST_BOOKS.approvedBook}`,
      adminCookie,
    );
    expect(res.status).toBe(404);
  });

  it('admin → DELETE /api/books/{approvedBook} → 404', async () => {
    const res = await api.delete(`/api/books/${TEST_BOOKS.approvedBook}`, adminCookie);
    expect(res.status).toBe(404);

    // Verify book still exists for approved user
    const verify = await api.get(
      `/api/books/${TEST_BOOKS.approvedBook}`,
      approvedCookie,
    );
    expect(verify.status).toBe(200);
  });

  it('admin → GET /api/books/sections/{approvedSection} → 404', async () => {
    const res = await api.get(
      `/api/books/sections/${APPROVED_SECTION}`,
      adminCookie,
    );
    expect(res.status).toBe(404);
  });

  it('admin → PATCH /api/books/sections/{approvedSection} → 404', async () => {
    const res = await api.patch(
      `/api/books/sections/${APPROVED_SECTION}`,
      { content: 'admin trying to edit' },
      adminCookie,
    );
    expect(res.status).toBe(404);
  });
});
