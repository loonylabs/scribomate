/**
 * Public CMS API Tests
 *
 * Tests for:
 * - GET /api/cms/channels
 * - GET /api/cms/channels/[name]/books
 * - GET /api/cms/channels/[name]/[slug]
 *
 * @since Story cms01: CMS Foundation
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock dependencies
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

import { getAdminClient } from '@/lib/supabase/admin';
import { GET as getChannels } from '@/app/api/cms/channels/route';
import { GET as getChannelBooks } from '@/app/api/cms/channels/[name]/books/route';
import { GET as getBookDetail } from '@/app/api/cms/channels/[name]/[slug]/route';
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

const BOOK_JOIN_ROW = {
  id: 'cb-1',
  channel_id: 'ch-1',
  book_id: 'book-1',
  locale: 'de',
  slug: 'traumfee-lila',
  seo_description: 'Eine magische Geschichte',
  platform_links: { youtube: 'https://youtube.com/traumfee' },
  is_featured: true,
  display_order: 1,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
  book: {
    id: 'book-1',
    title: 'Traumfee Lila',
    book_data: { book: { language: 'de' } },
    cnt_book_sections: [{ id: 's1' }],
  },
};

describe('Public CMS API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /api/cms/channels', () => {
    it('returns only active channels', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: [CHANNEL_ROW], error: null })
      );
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const response = await getChannels();
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.data.channels).toHaveLength(1);
      expect(data.data.channels[0].name).toBe('kids');
    });

    it('sets Cache-Control header', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: [], error: null })
      );
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const response = await getChannels();
      expect(response.headers.get('Cache-Control')).toContain('s-maxage=300');
    });

    it('returns 500 on database error', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: null, error: { message: 'DB error' } })
      );
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const response = await getChannels();
      expect(response.status).toBe(500);
    });
  });

  describe('GET /api/cms/channels/[name]/books', () => {
    it('returns books for active channel', async () => {
      const mockFrom = vi.fn().mockImplementation((table: string) => {
        if (table === 'cms_channels') {
          return createChainableMock({ data: CHANNEL_ROW, error: null });
        }
        if (table === 'sys_jobs_export') {
          return createChainableMock({ data: [], error: null });
        }
        return createChainableMock({ data: [BOOK_JOIN_ROW], error: null });
      });
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const request = new NextRequest('http://localhost/api/cms/channels/kids/books');
      const context = { params: Promise.resolve({ name: 'kids' }) };
      const response = await getChannelBooks(request, context);
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
    });

    it('returns 404 for inactive channel', async () => {
      const inactiveChannel = { ...CHANNEL_ROW, is_active: false };
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: inactiveChannel, error: null })
      );
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const request = new NextRequest('http://localhost/api/cms/channels/teens/books');
      const context = { params: Promise.resolve({ name: 'teens' }) };
      const response = await getChannelBooks(request, context);

      expect(response.status).toBe(404);
    });

    it('returns 404 for unknown channel', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: null, error: { code: 'PGRST116', message: 'Not found' } })
      );
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const request = new NextRequest('http://localhost/api/cms/channels/nonexistent/books');
      const context = { params: Promise.resolve({ name: 'nonexistent' }) };
      const response = await getChannelBooks(request, context);

      expect(response.status).toBe(404);
    });
  });

  describe('GET /api/cms/channels/[name]/[slug]', () => {
    it('returns book detail', async () => {
      const mockFrom = vi.fn().mockImplementation((table: string) => {
        if (table === 'cms_channels') {
          return createChainableMock({ data: CHANNEL_ROW, error: null });
        }
        if (table === 'sys_jobs_export') {
          return createChainableMock({ data: [], error: null });
        }
        return createChainableMock({ data: BOOK_JOIN_ROW, error: null });
      });
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const request = new NextRequest('http://localhost/api/cms/channels/kids/traumfee-lila');
      const context = { params: Promise.resolve({ name: 'kids', slug: 'traumfee-lila' }) };
      const response = await getBookDetail(request, context);
      const data = await response.json();

      expect(response.status).toBe(200);
      expect(data.success).toBe(true);
    });

    it('returns 404 for unknown slug', async () => {
      const mockFrom = vi.fn().mockImplementation((table: string) => {
        if (table === 'cms_channels') {
          return createChainableMock({ data: CHANNEL_ROW, error: null });
        }
        // Slug not found
        return createChainableMock({ data: null, error: { code: 'PGRST116', message: 'Not found' } });
      });
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const request = new NextRequest('http://localhost/api/cms/channels/kids/nonexistent');
      const context = { params: Promise.resolve({ name: 'kids', slug: 'nonexistent' }) };
      const response = await getBookDetail(request, context);

      expect(response.status).toBe(404);
    });

    it('returns 404 when book belongs to different channel', async () => {
      const bookInDifferentChannel = { ...BOOK_JOIN_ROW, channel_id: 'ch-other' };
      const mockFrom = vi.fn().mockImplementation((table: string) => {
        if (table === 'cms_channels') {
          return createChainableMock({ data: CHANNEL_ROW, error: null });
        }
        if (table === 'sys_jobs_export') {
          return createChainableMock({ data: [], error: null });
        }
        return createChainableMock({ data: bookInDifferentChannel, error: null });
      });
      vi.mocked(getAdminClient).mockReturnValue({ from: mockFrom } as any);

      const request = new NextRequest('http://localhost/api/cms/channels/kids/traumfee-lila');
      const context = { params: Promise.resolve({ name: 'kids', slug: 'traumfee-lila' }) };
      const response = await getBookDetail(request, context);

      expect(response.status).toBe(404);
    });
  });
});
