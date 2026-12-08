/**
 * Admin CMS Channel Books API Tests
 *
 * Tests for:
 * - PATCH /api/admin/cms/channel-books/[id]
 * - DELETE /api/admin/cms/channel-books/[id]
 *
 * @since Story cms01: CMS Foundation
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock dependencies
vi.mock('@/lib/auth/requireAdmin', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { PATCH, DELETE } from '@/app/api/admin/cms/channel-books/[id]/route';
import { NextRequest } from 'next/server';

// --- Test helpers ---

function createChainableMock(finalResult: { data: any; error: any }) {
  const chainable: any = {};
  const methods = [
    'select', 'eq', 'neq', 'order', 'limit', 'single',
    'update', 'insert', 'delete', 'in',
  ];
  methods.forEach((method) => {
    chainable[method] = vi.fn().mockReturnValue(chainable);
  });
  chainable.then = (resolve: (value: any) => any, reject?: (reason: any) => any) =>
    Promise.resolve(finalResult).then(resolve, reject);
  return chainable;
}

const CHANNEL_BOOK_ROW = {
  id: 'cb-1',
  channel_id: 'ch-1',
  book_id: 'book-1',
  locale: 'de',
  slug: 'traumfee-lila',
  seo_description: 'Eine magische Geschichte',
  platform_links: {},
  is_featured: false,
  display_order: 1,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
};

function createRouteContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe('Admin CMS Channel Books API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(null);
  });

  describe('PATCH /api/admin/cms/channel-books/[id]', () => {
    it('updates slug on channel book', async () => {
      const updatedRow = { ...CHANNEL_BOOK_ROW, slug: 'new-slug' };
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: updatedRow, error: null })
      );
      const mockClient = { from: mockFrom };
      vi.mocked(getAdminClient).mockReturnValue(mockClient as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channel-books/cb-1', {
        method: 'PATCH',
        body: JSON.stringify({ slug: 'new-slug' }),
      });

      const response = await PATCH(request, createRouteContext('cb-1'));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
    });

    it('rejects invalid slug format', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: [], error: null })
      );
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channel-books/cb-1', {
        method: 'PATCH',
        body: JSON.stringify({ slug: 'Invalid Slug!' }),
      });

      const response = await PATCH(request, createRouteContext('cb-1'));
      expect(response.status).toBe(400);
    });

    it('returns 401 for non-admin', async () => {
      const mockAuthResponse = new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 403 });
      vi.mocked(requireAdmin).mockResolvedValue(mockAuthResponse as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channel-books/cb-1', {
        method: 'PATCH',
        body: JSON.stringify({ isFeatured: true }),
      });

      const response = await PATCH(request, createRouteContext('cb-1'));
      expect(response.status).toBe(403);
    });
  });

  describe('DELETE /api/admin/cms/channel-books/[id]', () => {
    it('deletes channel book assignment', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: null, error: null })
      );
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channel-books/cb-1', {
        method: 'DELETE',
      });

      const response = await DELETE(request, createRouteContext('cb-1'));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.deleted).toBe(true);
    });

    it('returns 401 for non-admin', async () => {
      const mockAuthResponse = new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 403 });
      vi.mocked(requireAdmin).mockResolvedValue(mockAuthResponse as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channel-books/cb-1', {
        method: 'DELETE',
      });

      const response = await DELETE(request, createRouteContext('cb-1'));
      expect(response.status).toBe(403);
    });
  });
});
