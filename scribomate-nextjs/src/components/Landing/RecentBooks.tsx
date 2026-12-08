'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { BookOpen, ChevronRight, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { BookManagementDialog } from '@/components/shared/BookManagementDialog';
import { BookSyncService, BookSummary } from '@/lib/services/bookSync.service';
import { apiEvents } from '@/lib/services/api.events';
import { useActivateAndNavigate } from '@/lib/hooks/useActivateAndNavigate';
import { RecentBookCard } from './RecentBookCard';
import { logger } from '@/lib/logging';

export function RecentBooks() {
  const { t } = useTranslation();
  const router = useRouter();
  const { activateAndNavigate } = useActivateAndNavigate();
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showBookDialog, setShowBookDialog] = useState(false);

  useEffect(() => {
    fetchRecentBooks();

    // Subscribe to book list changes (rename, delete)
    const unsubscribe = apiEvents.on('bookListChanged', () => {
      fetchRecentBooks();
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const fetchRecentBooks = async () => {
    try {
      const recentBooks = await BookSyncService.fetchRecentBooks(3);
      setBooks(recentBooks);
    } catch (err) {
      logger.error('Failed to fetch recent books', { context: 'RecentBooks', error: String(err) });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="rounded-xl bg-panel border border-border p-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-text-primary flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-accent-violet" />
          {t('landing.auth.books.title', 'Continue Writing')}
        </h2>
        <Button variant="ghost" size="sm" onClick={() => setShowBookDialog(true)}>
          {t('common.viewAll', 'View all')}
          <ChevronRight className="w-4 h-4 ml-1" />
        </Button>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex justify-center py-8">
          <Loader2 className="w-6 h-6 animate-spin text-text-muted" />
        </div>
      )}

      {/* Books Grid */}
      {!isLoading && books.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {books.map((book) => (
            <RecentBookCard key={book.id} book={book} />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && books.length === 0 && (
        <div className="text-center py-8">
          <BookOpen className="w-10 h-10 mx-auto mb-3 text-text-muted opacity-50" />
          <p className="text-sm text-text-secondary mb-4">
            {t('landing.auth.books.empty', 'No books yet. Create your first one!')}
          </p>
          <Button variant="cta" onClick={() => router.push('/mode-type-selection')}>
            <Plus className="w-4 h-4 mr-2" />
            {t('landing.auth.books.createFirst', 'Create Book')}
          </Button>
        </div>
      )}

      {/* Book Management Dialog */}
      <BookManagementDialog
        visible={showBookDialog}
        onClose={() => setShowBookDialog(false)}
        onBookSelected={async (bookId, book) => {
          setShowBookDialog(false);
          await activateAndNavigate(bookId, book);
        }}
        ctaButtonText={t('common.continue', 'Continue')}
        hideCtaButtonForActiveBook={false}
      />
    </div>
  );
}
