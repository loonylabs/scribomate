/**
 * Admin Blog Posts API Tests
 *
 * Covers:
 * - GET    /api/admin/cms/blog/posts
 * - POST   /api/admin/cms/blog/posts
 * - GET    /api/admin/cms/blog/posts/[id]
 * - PATCH  /api/admin/cms/blog/posts/[id]
 * - DELETE /api/admin/cms/blog/posts/[id]
 *
 * @since Blog CMS
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/auth/requireAdmin', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: vi.fn(),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  unstable_cache: <Args extends unknown[], R>(fn: (...args: Args) => R) => fn,
}));

import { requireAdmin } from '@/lib/auth/requireAdmin';
import { getAdminClient } from '@/lib/supabase/admin';
import { revalidatePath, revalidateTag } from 'next/cache';
import { logger } from '@/lib/logging';
import {
  GET as listPosts,
  POST as createPost,
} from '@/app/api/admin/cms/blog/posts/route';
import {
  GET as getPost,
  PATCH as patchPost,
  DELETE as deletePost,
} from '@/app/api/admin/cms/blog/posts/[id]/route';
import { NextRequest } from 'next/server';

// --- Helpers ---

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
  chainable.then = (resolve: (v: unknown) => unknown, reject?: (r: unknown) => unknown) =>
    Promise.resolve(finalResult).then(resolve, reject);
  return chainable;
}

function createMockAdminClient(result: { data: unknown; error: unknown }) {
  const mockFrom = vi.fn().mockReturnValue(createChainableMock(result));
  return { from: mockFrom };
}

function ctx(id: string) {
  return { params: Promise.resolve({ id }) };
}

const TIPTAP_DOC = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }],
};

const POST_ROW = {
  id: 'p-1',
  translation_group_id: 'g-1',
  locale: 'de',
  slug: 'kinderbuch',
  category: 'selbst-schreiben',
  title: 'Kinderbuch',
  excerpt: null,
  content: TIPTAP_DOC,
  tags: ['kinderbuch'],
  reading_time_minutes: 1,
  seo_title: null,
  seo_description: null,
  seo_keywords: null,
  is_published: true,
  show_cta: true,
  published_at: '2026-04-01T08:00:00Z',
  created_at: '2026-04-01T08:00:00Z',
  updated_at: '2026-04-01T08:00:00Z',
};

describe('Admin Blog Posts API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAdmin).mockResolvedValue(null);
  });

  // ---------------------------------------------------------------------------
  // GET /posts (list)
  // ---------------------------------------------------------------------------
  describe('GET /api/admin/cms/blog/posts', () => {
    it('returns all posts for admin', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: [POST_ROW], error: null }) as never,
      );
      const res = await listPosts();
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.posts).toHaveLength(1);
      expect(json.data.posts[0].slug).toBe('kinderbuch');
    });

    it('returns 403 for non-admin', async () => {
      vi.mocked(requireAdmin).mockResolvedValue(
        new Response(null, { status: 403 }) as never,
      );
      const res = await listPosts();
      expect(res.status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // POST /posts (create)
  // ---------------------------------------------------------------------------
  describe('POST /api/admin/cms/blog/posts', () => {
    it('creates a post with valid payload', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: POST_ROW, error: null }) as never,
      );

      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts', {
        method: 'POST',
        body: JSON.stringify({
          locale: 'de',
          slug: 'kinderbuch',
          category: 'selbst-schreiben',
          title: 'Kinderbuch',
          content: TIPTAP_DOC,
          tags: ['kinderbuch'],
          isPublished: true,
        }),
      });
      const res = await createPost(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.post.slug).toBe('kinderbuch');
    });

    it('revalidates blog paths and cover-cache tag when creating a published post', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: POST_ROW, error: null }) as never,
      );

      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts', {
        method: 'POST',
        body: JSON.stringify({
          locale: 'de',
          slug: 'kinderbuch',
          category: 'selbst-schreiben',
          title: 'Kinderbuch',
          content: TIPTAP_DOC,
          isPublished: true,
        }),
      });
      await createPost(req);

      expect(revalidatePath).toHaveBeenCalledTimes(4);
      expect(revalidatePath).toHaveBeenCalledWith('/blog');
      expect(revalidatePath).toHaveBeenCalledWith('/blog/[category]', 'page');
      expect(revalidatePath).toHaveBeenCalledWith('/blog/[category]/[slug]', 'page');
      expect(revalidatePath).toHaveBeenCalledWith('/sitemap.xml');
      expect(revalidateTag).toHaveBeenCalledWith('blog-cover', 'default');
    });

    it('does NOT revalidate when creating a draft', async () => {
      const draftRow = { ...POST_ROW, is_published: false, published_at: null };
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: draftRow, error: null }) as never,
      );

      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts', {
        method: 'POST',
        body: JSON.stringify({
          locale: 'de',
          slug: 'kinderbuch',
          category: 'selbst-schreiben',
          title: 'Kinderbuch',
          content: TIPTAP_DOC,
          isPublished: false,
        }),
      });
      const res = await createPost(req);
      expect(res.status).toBe(200);
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(revalidateTag).not.toHaveBeenCalled();
    });

    it('rejects invalid slug (uppercase)', async () => {
      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts', {
        method: 'POST',
        body: JSON.stringify({
          locale: 'de',
          slug: 'Kinderbuch',
          category: 'selbst-schreiben',
          title: 'X',
          content: TIPTAP_DOC,
        }),
      });
      const res = await createPost(req);
      expect(res.status).toBe(400);
    });

    it('rejects unknown fields (strict schema)', async () => {
      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts', {
        method: 'POST',
        body: JSON.stringify({
          locale: 'de',
          slug: 'foo',
          category: 'selbst-schreiben',
          title: 'X',
          content: TIPTAP_DOC,
          unknownField: 'oops',
        }),
      });
      const res = await createPost(req);
      expect(res.status).toBe(400);
    });

    it('rejects content missing type=doc', async () => {
      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts', {
        method: 'POST',
        body: JSON.stringify({
          locale: 'de',
          slug: 'foo',
          category: 'selbst-schreiben',
          title: 'X',
          content: { type: 'paragraph' }, // Wrong root type
        }),
      });
      const res = await createPost(req);
      expect(res.status).toBe(400);
    });

    it('rejects unsupported locale', async () => {
      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts', {
        method: 'POST',
        body: JSON.stringify({
          locale: 'fr',
          slug: 'foo',
          category: 'selbst-schreiben',
          title: 'X',
          content: TIPTAP_DOC,
        }),
      });
      const res = await createPost(req);
      expect(res.status).toBe(400);
    });

    it('rejects unknown category', async () => {
      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts', {
        method: 'POST',
        body: JSON.stringify({
          locale: 'de',
          slug: 'foo',
          category: 'unknown-category',
          title: 'X',
          content: TIPTAP_DOC,
        }),
      });
      const res = await createPost(req);
      expect(res.status).toBe(400);
    });
  });

  // ---------------------------------------------------------------------------
  // GET /posts/[id]
  // ---------------------------------------------------------------------------
  describe('GET /api/admin/cms/blog/posts/[id]', () => {
    it('returns post by id', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: POST_ROW, error: null }) as never,
      );
      const res = await getPost(
        new NextRequest('http://localhost/api/admin/cms/blog/posts/p-1'),
        ctx('p-1'),
      );
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.post.id).toBe('p-1');
    });

    it('returns 404 when not found', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: null, error: null }) as never,
      );
      const res = await getPost(
        new NextRequest('http://localhost/api/admin/cms/blog/posts/missing'),
        ctx('missing'),
      );
      expect(res.status).toBe(404);
    });
  });

  // ---------------------------------------------------------------------------
  // PATCH /posts/[id]
  // ---------------------------------------------------------------------------
  describe('PATCH /api/admin/cms/blog/posts/[id]', () => {
    it('updates post title', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: { ...POST_ROW, title: 'New' }, error: null }) as never,
      );
      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts/p-1', {
        method: 'PATCH',
        body: JSON.stringify({ title: 'New' }),
      });
      const res = await patchPost(req, ctx('p-1'));
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.post.title).toBe('New');
    });

    it('revalidates blog paths and cover-cache tag on every update', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: POST_ROW, error: null }) as never,
      );
      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts/p-1', {
        method: 'PATCH',
        body: JSON.stringify({ title: 'New' }),
      });
      await patchPost(req, ctx('p-1'));

      expect(revalidatePath).toHaveBeenCalledTimes(4);
      expect(revalidatePath).toHaveBeenCalledWith('/blog');
      expect(revalidatePath).toHaveBeenCalledWith('/blog/[category]', 'page');
      expect(revalidatePath).toHaveBeenCalledWith('/blog/[category]/[slug]', 'page');
      expect(revalidatePath).toHaveBeenCalledWith('/sitemap.xml');
      expect(revalidateTag).toHaveBeenCalledWith('blog-cover', 'default');
    });

    it('returns 200 and logs a warning when revalidatePath throws', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: POST_ROW, error: null }) as never,
      );
      vi.mocked(revalidatePath).mockImplementationOnce(() => {
        throw new Error('cache backend unreachable');
      });

      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts/p-1', {
        method: 'PATCH',
        body: JSON.stringify({ title: 'New' }),
      });
      const res = await patchPost(req, ctx('p-1'));

      expect(res.status).toBe(200);
      expect(logger.warn).toHaveBeenCalledWith(
        '[Blog] revalidatePath failed',
        expect.objectContaining({ context: 'revalidateBlogPaths' }),
      );
    });

    it('rejects invalid payload', async () => {
      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts/p-1', {
        method: 'PATCH',
        body: JSON.stringify({ slug: 'INVALID UPPER' }),
      });
      const res = await patchPost(req, ctx('p-1'));
      expect(res.status).toBe(400);
    });

    it('updates content and recalculates reading time', async () => {
      // Capture the update payload to verify reading_time_minutes is set
      let capturedUpdate: Record<string, unknown> | null = null;
      const chainable: Record<string, unknown> = {};
      const methods = ['select', 'eq', 'single', 'maybeSingle'];
      methods.forEach((m) => {
        (chainable as Record<string, () => unknown>)[m] = vi.fn().mockReturnValue(chainable);
      });
      chainable.update = vi.fn().mockImplementation((data: Record<string, unknown>) => {
        capturedUpdate = data;
        return chainable;
      });
      chainable.then = (resolve: (v: unknown) => unknown) =>
        Promise.resolve({ data: POST_ROW, error: null }).then(resolve);

      vi.mocked(getAdminClient).mockReturnValue({
        from: vi.fn().mockReturnValue(chainable),
      } as never);

      const longContent = {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{
              type: 'text',
              text: Array.from({ length: 400 }, () => 'word').join(' '),
            }],
          },
        ],
      };
      const req = new NextRequest('http://localhost/api/admin/cms/blog/posts/p-1', {
        method: 'PATCH',
        body: JSON.stringify({ content: longContent }),
      });
      await patchPost(req, ctx('p-1'));
      expect(capturedUpdate).toMatchObject({ reading_time_minutes: 2 });
    });
  });

  // ---------------------------------------------------------------------------
  // DELETE /posts/[id]
  // ---------------------------------------------------------------------------
  describe('DELETE /api/admin/cms/blog/posts/[id]', () => {
    it('deletes a post', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: null, error: null }) as never,
      );
      const res = await deletePost(
        new NextRequest('http://localhost/api/admin/cms/blog/posts/p-1', { method: 'DELETE' }),
        ctx('p-1'),
      );
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.data.deleted).toBe(true);
    });

    it('revalidates blog paths and cover-cache tag on every delete', async () => {
      vi.mocked(getAdminClient).mockReturnValue(
        createMockAdminClient({ data: null, error: null }) as never,
      );
      await deletePost(
        new NextRequest('http://localhost/api/admin/cms/blog/posts/p-1', { method: 'DELETE' }),
        ctx('p-1'),
      );

      expect(revalidatePath).toHaveBeenCalledTimes(4);
      expect(revalidatePath).toHaveBeenCalledWith('/blog');
      expect(revalidatePath).toHaveBeenCalledWith('/blog/[category]', 'page');
      expect(revalidatePath).toHaveBeenCalledWith('/blog/[category]/[slug]', 'page');
      expect(revalidatePath).toHaveBeenCalledWith('/sitemap.xml');
      expect(revalidateTag).toHaveBeenCalledWith('blog-cover', 'default');
    });

    it('returns 403 for non-admin', async () => {
      vi.mocked(requireAdmin).mockResolvedValue(
        new Response(null, { status: 403 }) as never,
      );
      const res = await deletePost(
        new NextRequest('http://localhost/api/admin/cms/blog/posts/p-1', { method: 'DELETE' }),
        ctx('p-1'),
      );
      expect(res.status).toBe(403);
    });
  });
});
