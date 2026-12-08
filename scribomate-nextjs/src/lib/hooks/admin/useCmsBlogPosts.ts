/**
 * Hook for managing blog posts in the admin UI.
 *
 * @since Blog CMS
 */

import { useState, useCallback, useEffect } from 'react';
import { blogService } from '@/lib/services/blog.service';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import type { CmsBlogPost } from '@/lib/types/cms-blog.types';
import type {
  CreateBlogPostBody,
  UpdateBlogPostBody,
} from '@/lib/api/schemas/blog.schemas';

export function useCmsBlogPosts() {
  const toast = useToast();
  const [posts, setPosts] = useState<CmsBlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPosts = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await blogService.list();
      setPosts(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load blog posts';
      logger.error('Failed to load blog posts', { context: 'useCmsBlogPosts', error: msg });
      setError(msg);
      toast.error('Failed to load blog posts');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const createPost = useCallback(
    async (data: CreateBlogPostBody) => {
      try {
        const created = await blogService.create(data);
        setPosts((prev) => [created, ...prev]);
        toast.success('Post erstellt');
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create post';
        logger.error('Failed to create blog post', { context: 'useCmsBlogPosts', error: msg });
        toast.error(msg);
        throw err;
      }
    },
    [toast],
  );

  const updatePost = useCallback(
    async (id: string, data: UpdateBlogPostBody) => {
      try {
        const updated = await blogService.update(id, data);
        setPosts((prev) => prev.map((p) => (p.id === id ? updated : p)));
        toast.success('Post aktualisiert');
        return updated;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update post';
        logger.error('Failed to update blog post', { context: 'useCmsBlogPosts', error: msg });
        toast.error(msg);
        throw err;
      }
    },
    [toast],
  );

  const deletePost = useCallback(
    async (id: string) => {
      try {
        await blogService.delete(id);
        setPosts((prev) => prev.filter((p) => p.id !== id));
        toast.success('Post gelöscht');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete post';
        logger.error('Failed to delete blog post', { context: 'useCmsBlogPosts', error: msg });
        toast.error(msg);
        throw err;
      }
    },
    [toast],
  );

  return { posts, loading, error, loadPosts, createPost, updatePost, deletePost };
}
