/**
 * CMS Admin Service
 *
 * API client wrapper for CMS admin endpoints (channels + channel books).
 *
 * @since Story cms02: CMS Admin UI
 */

import { apiClient } from '@/lib/services/api.client';
import type {
  CmsChannel,
  CmsChannelBook,
  CmsChannelBookWithDetails,
  UpdateChannelInput,
  UpdateChannelBookInput,
} from '@/lib/types/cms.types';
import type { AddChannelBookInput } from '@/lib/api/schemas/cms.schemas';

// Response types matching backend successResponse({ ... })
// successResponse wraps data as { success: true, data: T }
interface ApiResponse<T> {
  success: boolean;
  data: T;
}

interface ChannelsData {
  channels: CmsChannel[];
}

interface ChannelData {
  channel: CmsChannel;
}

interface ChannelBooksData {
  books: CmsChannelBookWithDetails[];
}

interface ChannelBookData {
  channelBook: CmsChannelBook;
}

interface DeleteData {
  deleted: boolean;
}

// Book type for the selector (from admin books endpoint)
export interface AdminBookForSelector {
  id: string;
  title: string;
  created_at: string;
  section_count: number;
  has_audio: boolean;
  seoDescription?: string;
}

interface AdminBooksData {
  books: AdminBookForSelector[];
}

export const cmsService = {
  // === Channels ===

  fetchChannels: async (): Promise<CmsChannel[]> => {
    const response = await apiClient.get<ApiResponse<ChannelsData>>('/api/admin/cms/channels');
    return response.data.channels;
  },

  updateChannel: async (id: string, data: UpdateChannelInput): Promise<CmsChannel> => {
    const response = await apiClient.patch<ApiResponse<ChannelData>>(
      `/api/admin/cms/channels/${id}`,
      data
    );
    return response.data.channel;
  },

  // === Channel Books ===

  fetchChannelBooks: async (channelId: string): Promise<CmsChannelBookWithDetails[]> => {
    const response = await apiClient.get<ApiResponse<ChannelBooksData>>(
      `/api/admin/cms/channels/${channelId}/books`
    );
    return response.data.books;
  },

  addBookToChannel: async (
    channelId: string,
    data: AddChannelBookInput
  ): Promise<CmsChannelBook> => {
    const response = await apiClient.post<ApiResponse<ChannelBookData>>(
      `/api/admin/cms/channels/${channelId}/books`,
      data
    );
    return response.data.channelBook;
  },

  updateChannelBook: async (
    id: string,
    data: UpdateChannelBookInput
  ): Promise<CmsChannelBook> => {
    const response = await apiClient.patch<ApiResponse<ChannelBookData>>(
      `/api/admin/cms/channel-books/${id}`,
      data
    );
    return response.data.channelBook;
  },

  removeChannelBook: async (id: string): Promise<void> => {
    await apiClient.delete<ApiResponse<DeleteData>>(`/api/admin/cms/channel-books/${id}`);
  },

  // === Admin's own books (for book selector) ===

  fetchAdminBooks: async (): Promise<AdminBookForSelector[]> => {
    const response = await apiClient.get<ApiResponse<AdminBooksData>>('/api/admin/books');
    return response.data.books;
  },
};
