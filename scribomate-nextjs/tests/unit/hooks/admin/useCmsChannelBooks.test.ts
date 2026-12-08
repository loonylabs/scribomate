// @vitest-environment jsdom
/**
 * useCmsChannelBooks Hook Tests
 *
 * @since Story cms02: CMS Admin UI
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

vi.mock('@/lib/services/cms.service', () => ({
  cmsService: {
    fetchChannelBooks: vi.fn(),
    addBookToChannel: vi.fn(),
    updateChannelBook: vi.fn(),
    removeChannelBook: vi.fn(),
  },
}));

const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
};

vi.mock('@/lib/hooks/useToast', () => ({
  useToast: () => mockToast,
}));

const mockT = (key: string, fallback: string) => fallback || key;
const mockI18n = { language: 'en' };

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: mockT,
    i18n: mockI18n,
  }),
}));

vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { useCmsChannelBooks } from '@/lib/hooks/admin/useCmsChannelBooks';
import { cmsService } from '@/lib/services/cms.service';
import type { CmsChannelBookWithDetails } from '@/lib/types/cms.types';

const mockBook: CmsChannelBookWithDetails = {
  id: 'cb-1',
  channelId: 'ch-1',
  bookId: 'book-1',
  locale: 'de',
  slug: 'test-book',
  seoDescription: 'Test',
  seoKeywords: null,
  platformLinks: {},
  isFeatured: false,
  publicPdfUrl: null,
  publicAudioUrl: null,
  publicCoverUrl: null,
  displayOrder: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  bookTitle: 'Test Book',
  bookLanguage: 'de',
  sectionCount: 5,
  hasAudio: false,
};

describe('useCmsChannelBooks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('does not load when channelId is null', () => {
    const { result } = renderHook(() => useCmsChannelBooks(null));

    expect(result.current.loading).toBe(false);
    expect(result.current.books).toEqual([]);
    expect(cmsService.fetchChannelBooks).not.toHaveBeenCalled();
  });

  test('loads books when channelId is provided', async () => {
    vi.mocked(cmsService.fetchChannelBooks).mockResolvedValue([mockBook]);

    const { result } = renderHook(() => useCmsChannelBooks('ch-1'));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.books).toEqual([mockBook]);
    expect(cmsService.fetchChannelBooks).toHaveBeenCalledWith('ch-1');
  });

  test('addBook calls service and reloads list', async () => {
    vi.mocked(cmsService.fetchChannelBooks).mockResolvedValue([mockBook]);
    vi.mocked(cmsService.addBookToChannel).mockResolvedValue(mockBook);

    const { result } = renderHook(() => useCmsChannelBooks('ch-1'));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.addBook({ bookId: 'book-1', locale: 'de' });
    });

    // fetchChannelBooks called: once on mount + once after add
    expect(cmsService.fetchChannelBooks).toHaveBeenCalledTimes(2);
  });

  test('removeBook calls service and reloads list', async () => {
    vi.mocked(cmsService.fetchChannelBooks).mockResolvedValue([mockBook]);
    vi.mocked(cmsService.removeChannelBook).mockResolvedValue();

    const { result } = renderHook(() => useCmsChannelBooks('ch-1'));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.removeBook('cb-1');
    });

    expect(cmsService.removeChannelBook).toHaveBeenCalledWith('cb-1');
  });

  test('updateBook calls service with correct params', async () => {
    vi.mocked(cmsService.fetchChannelBooks).mockResolvedValue([mockBook]);
    vi.mocked(cmsService.updateChannelBook).mockResolvedValue({ ...mockBook, isFeatured: true });

    const { result } = renderHook(() => useCmsChannelBooks('ch-1'));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.updateBook('cb-1', { isFeatured: true });
    });

    expect(cmsService.updateChannelBook).toHaveBeenCalledWith('cb-1', { isFeatured: true });
  });

  test('sets error on fetch failure', async () => {
    vi.mocked(cmsService.fetchChannelBooks).mockRejectedValue(new Error('Load failed'));

    const { result } = renderHook(() => useCmsChannelBooks('ch-1'));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBe('Load failed');
  });
});
