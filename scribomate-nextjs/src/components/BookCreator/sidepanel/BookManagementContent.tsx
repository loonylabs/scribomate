/**
 * BookManagementContent - Book Management tab content for UnifiedSidepanel
 *
 * Shows book management dialog and info that exports are available in Section Creator.
 * Export functionality was moved to Section Creator for better UX (ER04).
 *
 * @since Export Alignment v1.0 (ER04)
 * @renamed from ImportExportContent (Jan 2026) - no import functionality exists
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { Library, Info } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { BookManagementDialog } from '@/components/shared/BookManagementDialog';
import { BookSyncService, type BookSummary } from '@/lib/services/bookSync.service';
import { getBookNavigationTarget } from '@/lib/utils';
import { logger } from '@/lib/logging';

/* ========== Props Interface ========== */

export interface BookManagementContentProps {
  // No props needed
}

/* ========== Component ========== */

export function BookManagementContent(props: BookManagementContentProps) {
  const { t } = useTranslation();
  const router = useRouter();

  // Book Management Dialog state
  const [showBookManagementDialog, setShowBookManagementDialog] = useState(false);

  // Handle book selection - activate book on server and navigate to appropriate page
  const handleBookSelected = async (bookId: string, book?: BookSummary) => {
    setShowBookManagementDialog(false);
    // Activate book on server first (sets is_active flag in database)
    await BookSyncService.activateBook(bookId);

    // Navigate based on book state (story-spark, whiteboard in progress, or book-creator)
    const { path, reason } = getBookNavigationTarget(book);

    logger.debug('BookManagementContent navigation', {
      context: 'BookManagementContent',
      metadata: {
        bookId,
        reason,
        path,
        entry_strategy: book?.entry_strategy,
        whiteboard_complete: book?.whiteboard_complete,
        creation_mode: book?.creation_mode,
      },
    });

    router.push(path);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      {/* Info message - exports moved to Section Creator */}
      <div className="flex gap-3 p-3 rounded-lg bg-surface border border-border">
        <Info className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
        <div>
          <p className="text-sm text-text-secondary">
            {t(
              'exportPublishing.usesSectionCreator',
              'PDF and audio exports are available in the Section Creator after you finish writing your book.'
            )}
          </p>
        </div>
      </div>

      {/* Book Management Button */}
      <Button
        variant="secondary"
        onClick={() => setShowBookManagementDialog(true)}
        className="w-full"
      >
        <Library className="w-4 h-4 mr-2" />
        {t('bookManagement.manageBooks', 'Manage Books')}
      </Button>

      <BookManagementDialog
        visible={showBookManagementDialog}
        onClose={() => setShowBookManagementDialog(false)}
        onBookSelected={handleBookSelected}
        ctaButtonText={t('bookManagement.switchBook', 'Switch Book')}
      />
    </div>
  );
}

export default BookManagementContent;
