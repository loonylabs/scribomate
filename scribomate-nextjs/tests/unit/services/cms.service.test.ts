import { describe, test, expect, vi, beforeEach } from 'vitest';
import { apiClient } from '@/lib/services/api.client';
import { cmsService } from '@/lib/services/cms.service';
import type { CmsChannel, CmsChannelBook, CmsChannelBookWithDetails } from '@/lib/types/cms.types';

vi.mock('@/lib/services/api.client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockChannel: CmsChannel = {
  id: 'ch-1',
  name: 'kids',
  emoji: '🧸',
  accentColor: 'text-red-400',
  titleKey: 'channels.lines.kids.title',
  descriptionKey: 'channels.lines.kids.description',
  platformLinks: { youtube_de: 'https://youtube.com/de' },
  displayOrder: 1,
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const mockChannelBook: CmsChannelBookWithDetails = {
  id: 'cb-1',
  channelId: 'ch-1',
  bookId: 'book-1',
  locale: 'de',
  slug: 'test-book',
  seoDescription: 'A test book',
  seoKeywords: null,
  platformLinks: { youtube: 'https://youtube.com/video' },
  isFeatured: false,
  publicPdfUrl: null,
  publicCoverUrl: null,
  publicAudioUrl: null,
  displayOrder: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  bookTitle: 'Test Book',
  bookLanguage: 'de',
  sectionCount: 5,
  hasAudio: true,
};

describe('cmsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('fetchChannels', () => {
    test('calls correct endpoint and returns channels', async () => {
      vi.mocked(apiClient.get).mockResolvedValue({ data: { channels: [mockChannel] } });

      const result = await cmsService.fetchChannels();

      expect(apiClient.get).toHaveBeenCalledWith('/api/admin/cms/channels');
      expect(result).toEqual([mockChannel]);
    });
  });

  describe('updateChannel', () => {
    test('calls PATCH with correct payload', async () => {
      vi.mocked(apiClient.patch).mockResolvedValue({ data: { channel: { ...mockChannel, isActive: false } } });

      const result = await cmsService.updateChannel('ch-1', { isActive: false });

      expect(apiClient.patch).toHaveBeenCalledWith('/api/admin/cms/channels/ch-1', { isActive: false });
      expect(result.isActive).toBe(false);
    });
  });

  describe('fetchChannelBooks', () => {
    test('calls correct endpoint with channel ID', async () => {
      vi.mocked(apiClient.get).mockResolvedValue({ data: { books: [mockChannelBook] } });

      const result = await cmsService.fetchChannelBooks('ch-1');

      expect(apiClient.get).toHaveBeenCalledWith('/api/admin/cms/channels/ch-1/books');
      expect(result).toEqual([mockChannelBook]);
    });
  });

  describe('addBookToChannel', () => {
    test('calls POST with correct payload', async () => {
      const newBook: CmsChannelBook = { ...mockChannelBook };
      vi.mocked(apiClient.post).mockResolvedValue({ data: { channelBook: newBook } });

      const input = { bookId: 'book-1', locale: 'de', slug: 'test-book' };
      const result = await cmsService.addBookToChannel('ch-1', input);

      expect(apiClient.post).toHaveBeenCalledWith('/api/admin/cms/channels/ch-1/books', input);
      expect(result).toEqual(newBook);
    });
  });

  describe('updateChannelBook', () => {
    test('calls PATCH with correct payload', async () => {
      vi.mocked(apiClient.patch).mockResolvedValue({
        data: { channelBook: { ...mockChannelBook, isFeatured: true } },
      });

      const result = await cmsService.updateChannelBook('cb-1', { isFeatured: true });

      expect(apiClient.patch).toHaveBeenCalledWith('/api/admin/cms/channel-books/cb-1', { isFeatured: true });
      expect(result.isFeatured).toBe(true);
    });
  });

  describe('removeChannelBook', () => {
    test('calls DELETE with correct ID', async () => {
      vi.mocked(apiClient.delete).mockResolvedValue({ data: { deleted: true } });

      await cmsService.removeChannelBook('cb-1');

      expect(apiClient.delete).toHaveBeenCalledWith('/api/admin/cms/channel-books/cb-1');
    });
  });

  describe('fetchAdminBooks', () => {
    test('calls correct endpoint and returns books', async () => {
      const mockBooks = [
        { id: 'b1', title: 'Book 1', created_at: '2026-01-01', section_count: 3, has_audio: false },
      ];
      vi.mocked(apiClient.get).mockResolvedValue({ data: { books: mockBooks } });

      const result = await cmsService.fetchAdminBooks();

      expect(apiClient.get).toHaveBeenCalledWith('/api/admin/books');
      expect(result).toEqual(mockBooks);
    });
  });
});
