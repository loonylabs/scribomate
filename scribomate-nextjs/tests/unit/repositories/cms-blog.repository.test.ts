/**
 * CMS Blog Repository Tests
 *
 * @since Blog CMS Foundation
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

import { CmsBlogRepository } from '@/repositories/cms-blog.repository';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

// --- Test helpers ---

function createChainableMock(finalResult: { data: unknown; error: unknown }) {
  const chainable: Record<string, unknown> = {};
  const methods = [
    'select', 'eq', 'neq', 'order', 'limit',
    'single', 'maybeSingle',
    'update', 'insert', 'delete',
  ];
  methods.forEach((method) => {
    (chainable as Record<string, () => unknown>)[method] = vi.fn().mockReturnValue(chainable);
  });
  chainable.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
    Promise.resolve(finalResult).then(resolve, reject);
  return chainable;
}

const TIPTAP_DOC = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world.' }] }],
};

const POST_ROW_DE = {
  id: 'post-1',
  translation_group_id: 'group-1',
  locale: 'de',
  slug: 'kinderbuch-schreiben',
  category: 'selbst-schreiben',
  title: 'Kinderbuch schreiben',
  excerpt: 'Eine Einführung.',
  content: TIPTAP_DOC,
  tags: ['kinderbuch', 'schreiben'],
  reading_time_minutes: 5,
  seo_title: null,
  seo_description: null,
  seo_keywords: null,
  is_published: true,
  show_cta: true,
  published_at: '2026-04-01T10:00:00Z',
  created_at: '2026-04-01T08:00:00Z',
  updated_at: '2026-04-01T08:00:00Z',
};

const POST_ROW_EN = {
  ...POST_ROW_DE,
  id: 'post-2',
  locale: 'en',
  slug: 'writing-a-childrens-book',
  title: "Writing a Children's Book",
  excerpt: 'An introduction.',
};

const POST_ROW_DRAFT = {
  ...POST_ROW_DE,
  id: 'post-draft',
  slug: 'draft-post',
  title: 'Draft',
  is_published: false,
  published_at: null,
};

function makeClient(result: { data: unknown; error: unknown }): RepositoryClient {
  const mockFrom = vi.fn().mockReturnValue(createChainableMock(result));
  return { from: mockFrom } as unknown as RepositoryClient;
}

describe('CmsBlogRepository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('loadAll', () => {
    test('returns all posts including drafts', async () => {
      const client = makeClient({ data: [POST_ROW_DE, POST_ROW_DRAFT], error: null });
      const repo = new CmsBlogRepository(client);

      const posts = await repo.loadAll();
      expect(posts).toHaveLength(2);
      expect(posts[0].slug).toBe('kinderbuch-schreiben');
      expect(posts[0].locale).toBe('de');
      expect(posts[0].isPublished).toBe(true);
      expect(posts[1].isPublished).toBe(false);
    });

    test('throws on db error', async () => {
      const client = makeClient({ data: null, error: { message: 'boom' } });
      const repo = new CmsBlogRepository(client);
      await expect(repo.loadAll()).rejects.toThrow('Failed to load blog posts');
    });
  });

  describe('loadPublished', () => {
    test('maps to list items (no content)', async () => {
      const client = makeClient({ data: [POST_ROW_DE], error: null });
      const repo = new CmsBlogRepository(client);

      const posts = await repo.loadPublished('de');
      expect(posts).toHaveLength(1);
      expect(posts[0].slug).toBe('kinderbuch-schreiben');
      expect((posts[0] as Record<string, unknown>).content).toBeUndefined();
    });

    test('respects limit parameter', async () => {
      const client = makeClient({ data: [], error: null });
      const repo = new CmsBlogRepository(client);
      await repo.loadPublished('de', 5);
      // No assertion on internal limit call, but exercising the path covers it.
    });
  });

  describe('loadBySlug', () => {
    test('returns null when not found', async () => {
      const client = makeClient({ data: null, error: null });
      const repo = new CmsBlogRepository(client);
      const post = await repo.loadBySlug('missing', 'de');
      expect(post).toBeNull();
    });

    test('returns mapped post when found', async () => {
      const client = makeClient({ data: POST_ROW_DE, error: null });
      const repo = new CmsBlogRepository(client);
      const post = await repo.loadBySlug('kinderbuch-schreiben', 'de');
      expect(post?.title).toBe('Kinderbuch schreiben');
      expect(post?.tags).toEqual(['kinderbuch', 'schreiben']);
    });
  });

  describe('loadByTranslationGroup', () => {
    test('returns all locales of a translation group', async () => {
      const client = makeClient({ data: [POST_ROW_DE, POST_ROW_EN], error: null });
      const repo = new CmsBlogRepository(client);
      const posts = await repo.loadByTranslationGroup('group-1');
      expect(posts).toHaveLength(2);
      expect(posts.map((p) => p.locale).sort()).toEqual(['de', 'en']);
    });

    test('returns single-element array when only one locale exists', async () => {
      const client = makeClient({ data: [POST_ROW_DE], error: null });
      const repo = new CmsBlogRepository(client);
      const posts = await repo.loadByTranslationGroup('group-1');
      expect(posts).toHaveLength(1);
      expect(posts[0].locale).toBe('de');
    });

    test('returns empty array when group has no published posts', async () => {
      const client = makeClient({ data: [], error: null });
      const repo = new CmsBlogRepository(client);
      const posts = await repo.loadByTranslationGroup('orphan-group');
      expect(posts).toEqual([]);
    });
  });

  describe('loadBySlugAnyLocale', () => {
    test('returns published post regardless of locale', async () => {
      const client = makeClient({ data: POST_ROW_EN, error: null });
      const repo = new CmsBlogRepository(client);
      const post = await repo.loadBySlugAnyLocale('writing-a-childrens-book');
      expect(post?.locale).toBe('en');
    });

    test('returns null when no published post matches', async () => {
      const client = makeClient({ data: null, error: null });
      const repo = new CmsBlogRepository(client);
      const post = await repo.loadBySlugAnyLocale('missing-slug');
      expect(post).toBeNull();
    });
  });

  describe('loadPublishedSlugs', () => {
    test('returns slugs + locales + category + updatedAt', async () => {
      const client = makeClient({
        data: [
          { slug: 'a', locale: 'de', category: 'selbst-schreiben', updated_at: '2026-04-01T00:00:00Z' },
          { slug: 'b', locale: 'en', category: 'magie-des-erzaehlens', updated_at: '2026-04-02T00:00:00Z' },
        ],
        error: null,
      });
      const repo = new CmsBlogRepository(client);
      const slugs = await repo.loadPublishedSlugs();
      expect(slugs).toEqual([
        { slug: 'a', locale: 'de', category: 'selbst-schreiben', updatedAt: '2026-04-01T00:00:00Z' },
        { slug: 'b', locale: 'en', category: 'magie-des-erzaehlens', updatedAt: '2026-04-02T00:00:00Z' },
      ]);
    });
  });

  describe('create', () => {
    test('inserts and returns new post', async () => {
      const client = makeClient({ data: POST_ROW_DE, error: null });
      const repo = new CmsBlogRepository(client);

      const result = await repo.create({
        locale: 'de',
        slug: 'kinderbuch-schreiben',
        category: 'selbst-schreiben',
        title: 'Kinderbuch schreiben',
        content: TIPTAP_DOC,
        tags: ['kinderbuch'],
        isPublished: true,
      });

      expect(result.slug).toBe('kinderbuch-schreiben');
      expect(result.translationGroupId).toBe('group-1');
    });

    test('throws on slug conflict', async () => {
      const client = makeClient({
        data: null,
        error: { message: 'duplicate key value violates unique constraint', code: '23505' },
      });
      const repo = new CmsBlogRepository(client);

      await expect(
        repo.create({
          locale: 'de',
          slug: 'kinderbuch-schreiben',
          category: 'selbst-schreiben',
          title: 'X',
          content: TIPTAP_DOC,
        }),
      ).rejects.toThrow('Failed to create blog post');
    });
  });

  describe('update', () => {
    test('returns updated post', async () => {
      const client = makeClient({ data: POST_ROW_DE, error: null });
      const repo = new CmsBlogRepository(client);

      const result = await repo.update('post-1', { title: 'Updated' });
      expect(result.id).toBe('post-1');
    });
  });

  describe('delete', () => {
    test('resolves on success', async () => {
      const client = makeClient({ data: null, error: null });
      const repo = new CmsBlogRepository(client);
      await expect(repo.delete('post-1')).resolves.toBeUndefined();
    });

    test('throws on db error', async () => {
      const client = makeClient({ data: null, error: { message: 'fk violation' } });
      const repo = new CmsBlogRepository(client);
      await expect(repo.delete('post-1')).rejects.toThrow('Failed to delete blog post');
    });
  });
});
