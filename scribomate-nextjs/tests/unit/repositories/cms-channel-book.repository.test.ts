/**
 * CMS Channel Book Repository Tests
 *
 * @since Story cms01: CMS Foundation
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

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

import { CmsChannelBookRepository } from '@/repositories/cms-channel-book.repository';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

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
    cnt_book_sections: [{ id: 's1' }, { id: 's2' }],
  },
};

const PLAIN_ROW = {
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
};

function createMockClient(options: {
  data?: any;
  dataArray?: any[];
  error?: { message: string; code?: string } | null;
  audioJobs?: any[];
}) {
  const mockFrom = vi.fn().mockImplementation((table: string) => {
    if (table === 'sys_jobs_export') {
      return createChainableMock({ data: options.audioJobs ?? [], error: null });
    }
    const result = options.dataArray
      ? { data: options.dataArray, error: options.error ?? null }
      : { data: options.data ?? null, error: options.error ?? null };
    return createChainableMock(result);
  });

  return { from: mockFrom } as unknown as RepositoryClient;
}

describe('CmsChannelBookRepository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('loadByChannel', () => {
    test('returns enriched books for channel', async () => {
      const client = createMockClient({ dataArray: [BOOK_JOIN_ROW], audioJobs: [{ book_id: 'book-1' }] });
      const repo = new CmsChannelBookRepository(client);

      const books = await repo.loadByChannel('ch-1');

      expect(books).toHaveLength(1);
      expect(books[0].bookTitle).toBe('Traumfee Lila');
      expect(books[0].sectionCount).toBe(2);
      expect(books[0].hasAudio).toBe(true);
      expect(books[0].slug).toBe('traumfee-lila');
      expect(books[0].isFeatured).toBe(true);
    });

    test('returns empty array for channel with no books', async () => {
      const client = createMockClient({ dataArray: [] });
      const repo = new CmsChannelBookRepository(client);

      const books = await repo.loadByChannel('ch-1');
      expect(books).toEqual([]);
    });

    test('throws on database error', async () => {
      const client = createMockClient({ dataArray: [], error: { message: 'DB error' } });
      const repo = new CmsChannelBookRepository(client);

      await expect(repo.loadByChannel('ch-1')).rejects.toThrow('Failed to load channel books');
    });
  });

  describe('loadBySlug', () => {
    test('returns enriched book details by slug', async () => {
      const client = createMockClient({ data: BOOK_JOIN_ROW, audioJobs: [] });
      const repo = new CmsChannelBookRepository(client);

      const book = await repo.loadBySlug('traumfee-lila');

      expect(book).not.toBeNull();
      expect(book!.slug).toBe('traumfee-lila');
      expect(book!.bookTitle).toBe('Traumfee Lila');
      expect(book!.hasAudio).toBe(false);
    });

    test('returns null for unknown slug', async () => {
      const client = createMockClient({ data: null, error: { code: 'PGRST116', message: 'Not found' } });
      const repo = new CmsChannelBookRepository(client);

      const book = await repo.loadBySlug('nonexistent');
      expect(book).toBeNull();
    });
  });

  describe('loadFeatured', () => {
    test('returns only is_featured=true entries', async () => {
      const client = createMockClient({ dataArray: [BOOK_JOIN_ROW], audioJobs: [] });
      const repo = new CmsChannelBookRepository(client);

      const books = await repo.loadFeatured();

      expect(books).toHaveLength(1);
      expect(books[0].isFeatured).toBe(true);
    });
  });

  describe('create', () => {
    test('creates and returns channel book', async () => {
      const client = createMockClient({ data: PLAIN_ROW });
      const repo = new CmsChannelBookRepository(client);

      const result = await repo.create({
        channelId: 'ch-1',
        bookId: 'book-1',
        locale: 'de',
        slug: 'traumfee-lila',
      });

      expect(result.channelId).toBe('ch-1');
      expect(result.bookId).toBe('book-1');
      expect(result.slug).toBe('traumfee-lila');
    });

    test('throws on database error (e.g. duplicate)', async () => {
      const client = createMockClient({ data: null, error: { message: 'duplicate key value' } });
      const repo = new CmsChannelBookRepository(client);

      await expect(
        repo.create({ channelId: 'ch-1', bookId: 'book-1', locale: 'de' })
      ).rejects.toThrow('Failed to create channel book');
    });
  });

  describe('update', () => {
    test('updates and returns channel book', async () => {
      const updatedRow = { ...PLAIN_ROW, slug: 'new-slug' };
      const client = createMockClient({ data: updatedRow });
      const repo = new CmsChannelBookRepository(client);

      const result = await repo.update('cb-1', { slug: 'new-slug' });
      expect(result.slug).toBe('new-slug');
    });
  });

  describe('delete', () => {
    test('deletes without error', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: null, error: null })
      );
      const client = { from: mockFrom } as unknown as RepositoryClient;
      const repo = new CmsChannelBookRepository(client);

      await expect(repo.delete('cb-1')).resolves.not.toThrow();
    });

    test('throws on database error', async () => {
      const mockFrom = vi.fn().mockReturnValue(
        createChainableMock({ data: null, error: { message: 'Delete failed' } })
      );
      const client = { from: mockFrom } as unknown as RepositoryClient;
      const repo = new CmsChannelBookRepository(client);

      await expect(repo.delete('cb-1')).rejects.toThrow('Failed to delete channel book');
    });
  });

  describe('isSlugTaken', () => {
    test('returns true for existing slug', async () => {
      const client = createMockClient({ dataArray: [{ id: 'cb-1' }] });
      const repo = new CmsChannelBookRepository(client);

      const taken = await repo.isSlugTaken('traumfee-lila');
      expect(taken).toBe(true);
    });

    test('returns false for available slug', async () => {
      const client = createMockClient({ dataArray: [] });
      const repo = new CmsChannelBookRepository(client);

      const taken = await repo.isSlugTaken('available-slug');
      expect(taken).toBe(false);
    });
  });
});
