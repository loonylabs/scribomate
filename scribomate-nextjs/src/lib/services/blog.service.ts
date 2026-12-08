/**
 * Blog Admin Service
 *
 * API client wrapper for blog admin endpoints.
 *
 * @since Blog CMS
 */

import { apiClient } from '@/lib/services/api.client';
import type { CmsBlogPost } from '@/lib/types/cms-blog.types';
import type {
  CreateBlogPostBody,
  UpdateBlogPostBody,
} from '@/lib/api/schemas/blog.schemas';

interface ApiResponse<T> {
  success: boolean;
  data: T;
}
interface PostsData { posts: CmsBlogPost[]; }
interface PostData { post: CmsBlogPost; }
interface DeleteData { deleted: boolean; }

export const blogService = {
  list: async (): Promise<CmsBlogPost[]> => {
    const response = await apiClient.get<ApiResponse<PostsData>>('/api/admin/cms/blog/posts');
    return response.data.posts;
  },

  load: async (id: string): Promise<CmsBlogPost> => {
    const response = await apiClient.get<ApiResponse<PostData>>(`/api/admin/cms/blog/posts/${id}`);
    return response.data.post;
  },

  create: async (data: CreateBlogPostBody): Promise<CmsBlogPost> => {
    const response = await apiClient.post<ApiResponse<PostData>>('/api/admin/cms/blog/posts', data);
    return response.data.post;
  },

  update: async (id: string, data: UpdateBlogPostBody): Promise<CmsBlogPost> => {
    const response = await apiClient.patch<ApiResponse<PostData>>(
      `/api/admin/cms/blog/posts/${id}`,
      data,
    );
    return response.data.post;
  },

  delete: async (id: string): Promise<void> => {
    await apiClient.delete<ApiResponse<DeleteData>>(`/api/admin/cms/blog/posts/${id}`);
  },
};
