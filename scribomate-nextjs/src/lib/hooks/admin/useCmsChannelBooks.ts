/**
 * Hook for managing books within a CMS channel in the admin UI.
 *
 * @since Story cms02: CMS Admin UI
 */

import { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { cmsService } from '@/lib/services/cms.service';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import type {
  CmsChannelBookWithDetails,
  UpdateChannelBookInput,
} from '@/lib/types/cms.types';
import type { AddChannelBookInput } from '@/lib/api/schemas/cms.schemas';

export function useCmsChannelBooks(channelId: string | null) {
  const { t } = useTranslation();
  const toast = useToast();
  const [books, setBooks] = useState<CmsChannelBookWithDetails[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBooks = useCallback(async () => {
    if (!channelId) return;
    try {
      setLoading(true);
      setError(null);
      const data = await cmsService.fetchChannelBooks(channelId);
      setBooks(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load books';
      logger.error('Failed to load channel books', {
        context: 'useCmsChannelBooks',
        error: msg,
      });
      setError(msg);
      toast.error(t('admin.cms.booksLoadError', 'Failed to load books'));
    } finally {
      setLoading(false);
    }
  }, [channelId, t, toast]);

  useEffect(() => {
    if (channelId) {
      loadBooks();
    } else {
      setBooks([]);
    }
  }, [channelId, loadBooks]);

  const addBook = useCallback(
    async (data: AddChannelBookInput) => {
      if (!channelId) return;
      try {
        await cmsService.addBookToChannel(channelId, data);
        toast.success(t('admin.cms.bookAdded', 'Book added to channel'));
        await loadBooks();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to add book';
        logger.error('Failed to add book to channel', {
          context: 'useCmsChannelBooks',
          error: msg,
        });
        if (msg.includes('409') || msg.includes('conflict') || msg.includes('already')) {
          toast.error(t('admin.cms.bookDuplicate', 'This book is already in this channel'));
        } else {
          toast.error(t('admin.cms.addBookError', 'Failed to add book'));
        }
        throw err;
      }
    },
    [channelId, loadBooks, t, toast]
  );

  const updateBook = useCallback(
    async (bookId: string, data: UpdateChannelBookInput) => {
      try {
        await cmsService.updateChannelBook(bookId, data);
        toast.success(t('admin.cms.bookUpdated', 'Book updated'));
        await loadBooks();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update book';
        logger.error('Failed to update channel book', {
          context: 'useCmsChannelBooks',
          error: msg,
        });
        if (msg.includes('409') || msg.includes('Slug')) {
          toast.error(t('admin.cms.slugTaken', 'This slug is already in use'));
        } else {
          toast.error(t('admin.cms.updateBookError', 'Failed to update book'));
        }
        throw err;
      }
    },
    [loadBooks, t, toast]
  );

  const removeBook = useCallback(
    async (bookId: string) => {
      try {
        await cmsService.removeChannelBook(bookId);
        toast.success(t('admin.cms.bookRemoved', 'Book removed from channel'));
        await loadBooks();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to remove book';
        logger.error('Failed to remove channel book', {
          context: 'useCmsChannelBooks',
          error: msg,
        });
        toast.error(t('admin.cms.removeBookError', 'Failed to remove book'));
        throw err;
      }
    },
    [loadBooks, t, toast]
  );

  return { books, loading, error, loadBooks, addBook, updateBook, removeBook };
}
