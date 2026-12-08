/**
 * Admin CMS Channels API Tests
 *
 * Tests for:
 * - GET /api/admin/cms/channels
 * - PATCH /api/admin/cms/channels/[id]
 * - GET /api/admin/cms/channels/[id]/books
 * - POST /api/admin/cms/channels/[id]/books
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

vi.mock('@/lib/utils/bookMetadata', () => ({
  extractBookMetadata: vi.fn().mockReturnValue({ language: 'de', bookType: 'story' }),
}));

import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { GET as getChannels } from '@/app/api/admin/cms/channels/route';
import { PATCH as patchChannel } from '@/app/api/admin/cms/channels/[id]/route';
import { GET as getChannelBooks, POST as postChannelBook } from '@/app/api/admin/cms/channels/[id]/books/route';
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

const CHANNEL_ROW = {
  id: 'ch-1',
  name: 'kids',
  emoji: '🧸',
  accent_color: 'text-red-400',
  title_key: 'channels.lines.kids.title',
  description_key: 'channels.lines.kids.description',
  platform_links: {},
  display_order: 1,
  is_active: true,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
};

function createMockAdminClient(tableResults: Record<string, { data: any; error: any }>) {
  const mockFrom = vi.fn().mockImplementation((table: string) => {
    const result = tableResults[table] || { data: [], error: null };
    return createChainableMock(result);
  });
  return { from: mockFrom };
}

function createRouteContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe('Admin CMS Channels API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(null);
  });

  describe('GET /api/admin/cms/channels', () => {
    it('returns all channels for admin', async () => {
      const mockClient = createMockAdminClient({
        cms_channels: { data: [CHANNEL_ROW], error: null },
      });
      vi.mocked(getAdminClient).mockReturnValue(mockClient as any);

      const response = await getChannels();
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.channels).toHaveLength(1);
      expect(data.data.channels[0].name).toBe('kids');
    });

    it('returns 401 for non-admin', async () => {
      const mockAuthResponse = new Response(JSON.stringify({ error: 'Admin privileges required' }), {
        status: 403,
      });
      vi.mocked(requireAdmin).mockResolvedValue(mockAuthResponse as any);

      const response = await getChannels();
      expect(response.status).toBe(403);
    });
  });

  describe('PATCH /api/admin/cms/channels/[id]', () => {
    it('updates channel platform_links', async () => {
      const updatedRow = {
        ...CHANNEL_ROW,
        platform_links: { youtube_de: 'https://youtube.com/kids' },
      };
      const mockClient = createMockAdminClient({
        cms_channels: { data: updatedRow, error: null },
      });
      vi.mocked(getAdminClient).mockReturnValue(mockClient as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channels/ch-1', {
        method: 'PATCH',
        body: JSON.stringify({ platformLinks: { youtube_de: 'https://youtube.com/kids' } }),
      });

      const response = await patchChannel(request, createRouteContext('ch-1'));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
    });

    it('validates schema - rejects invalid fields', async () => {
      const mockClient = createMockAdminClient({
        cms_channels: { data: CHANNEL_ROW, error: null },
      });
      vi.mocked(getAdminClient).mockReturnValue(mockClient as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channels/ch-1', {
        method: 'PATCH',
        body: JSON.stringify({ invalidField: 'value' }),
      });

      const response = await patchChannel(request, createRouteContext('ch-1'));
      expect(response.status).toBe(400);
    });
  });

  describe('GET /api/admin/cms/channels/[id]/books', () => {
    it('returns books in channel', async () => {
      const bookRow = {
        id: 'cb-1',
        channel_id: 'ch-1',
        book_id: 'book-1',
        locale: 'de',
        slug: 'test-slug',
        seo_description: null,
        platform_links: {},
        is_featured: false,
        display_order: 1,
        created_at: '2026-03-01T00:00:00Z',
        updated_at: '2026-03-01T00:00:00Z',
        book: {
          id: 'book-1',
          title: 'Test Book',
          book_data: null,
          cnt_book_sections: [],
        },
      };
      const mockClient = createMockAdminClient({
        cms_channels: { data: CHANNEL_ROW, error: null },
        cms_channel_books: { data: [bookRow], error: null },
        sys_jobs_export: { data: [], error: null },
      });
      vi.mocked(getAdminClient).mockReturnValue(mockClient as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channels/ch-1/books');
      const response = await getChannelBooks(request, createRouteContext('ch-1'));
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
    });
  });

  describe('POST /api/admin/cms/channels/[id]/books', () => {
    it('adds book to channel', async () => {
      const newRow = {
        id: 'cb-new',
        channel_id: 'ch-1',
        book_id: 'book-1',
        locale: 'de',
        slug: 'test-book',
        seo_description: null,
        platform_links: {},
        is_featured: false,
        display_order: 0,
        created_at: '2026-03-01T00:00:00Z',
        updated_at: '2026-03-01T00:00:00Z',
      };
      const mockClient = createMockAdminClient({
        // Since 2026-08-05 the route checks that the book belongs to an
        // operator account (terms § 8 Abs. 5) — see channel-publishing.ts.
        cnt_books: { data: { id: '550e8400-e29b-41d4-a716-446655440000', user_id: 'admin-1' }, error: null },
        user_profiles: { data: { role: 'admin' }, error: null },
        cms_channels: { data: CHANNEL_ROW, error: null },
        cms_channel_books: { data: newRow, error: null },
      });
      vi.mocked(getAdminClient).mockReturnValue(mockClient as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channels/ch-1/books', {
        method: 'POST',
        body: JSON.stringify({
          bookId: '550e8400-e29b-41d4-a716-446655440000',
          locale: 'de',
          slug: 'test-book',
        }),
      });

      const response = await postChannelBook(request, createRouteContext('ch-1'));
      const data = await response.json();

      expect(response.status).toBe(201);
      expect(data.success).toBe(true);
    });

    it('rejects invalid bookId format', async () => {
      const mockClient = createMockAdminClient({
        cms_channels: { data: CHANNEL_ROW, error: null },
      });
      vi.mocked(getAdminClient).mockReturnValue(mockClient as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channels/ch-1/books', {
        method: 'POST',
        body: JSON.stringify({
          bookId: 'not-a-uuid',
          locale: 'de',
        }),
      });

      const response = await postChannelBook(request, createRouteContext('ch-1'));
      expect(response.status).toBe(400);
    });

    it('rejects duplicate slug', async () => {
      // Mock: channel exists, slug check returns existing entry
      const mockFrom = vi.fn().mockImplementation((table: string) => {
        if (table === 'cms_channels') {
          return createChainableMock({ data: CHANNEL_ROW, error: null });
        }
        // The publishing guard (terms § 8 Abs. 5) reads the book and its owner's
        // role before the slug is even checked — an operator-owned book, so this
        // case still reaches the duplicate-slug branch it is about.
        if (table === 'cnt_books') {
          return createChainableMock({
            data: { id: '550e8400-e29b-41d4-a716-446655440000', user_id: 'admin-1' },
            error: null,
          });
        }
        if (table === 'user_profiles') {
          return createChainableMock({ data: { role: 'admin' }, error: null });
        }
        // For slug check: return a result (slug exists)
        return createChainableMock({ data: [{ id: 'cb-existing' }], error: null });
      });
      const mockClient = { from: mockFrom };
      vi.mocked(getAdminClient).mockReturnValue(mockClient as any);

      const request = new NextRequest('http://localhost/api/admin/cms/channels/ch-1/books', {
        method: 'POST',
        body: JSON.stringify({
          bookId: '550e8400-e29b-41d4-a716-446655440000',
          locale: 'de',
          slug: 'taken-slug',
        }),
      });

      const response = await postChannelBook(request, createRouteContext('ch-1'));
      expect(response.status).toBe(409);
    });
  });
});
