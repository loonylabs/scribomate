'use client';

import { useTranslation } from 'react-i18next';
import { Sparkles, Globe, BookOpen, RefreshCw, ArrowRight } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { BookSummary } from '@/lib/services/bookSync.service';
import { useActivateAndNavigate } from '@/lib/hooks/useActivateAndNavigate';
import { formatRelativeTime } from '@/lib/utils/date';
import { cn } from '@/lib/utils';
import { isMiraCardsBook, getCreationModeBadge } from '@/lib/utils/bookDisplay';
import { ACTIVE_BOOK_STYLES, getActiveContainerClass } from '@/lib/config/activeState.config';

interface RecentBookCardProps {
  book: BookSummary;
}

export function RecentBookCard({ book }: RecentBookCardProps) {
  const { t, i18n } = useTranslation();
  const { activateAndNavigate } = useActivateAndNavigate();

  const isMira = isMiraCardsBook(book);
  const miraBadge = isMira ? getCreationModeBadge(book) : null;

  const handleContinue = async () => {
    await activateAndNavigate(book.id, book);
  };

  return (
    <div
      className={cn(
        'p-4 rounded-xl border-2 transition-all',
        getActiveContainerClass(book.is_active)
      )}
    >
      {/* Title and Active Badge */}
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-lg font-semibold text-text-primary truncate flex-1 mr-2">
          {book.title || t('bookManagement.untitled', 'Untitled')}
        </h4>
        {book.is_active && (
          <span className={cn(
            'px-2 py-1 text-xs font-bold rounded-full whitespace-nowrap',
            ACTIVE_BOOK_STYLES.badge
          )}>
            {t('bookManagement.active')}
          </span>
        )}
      </div>

      {/* Badges Row */}
      <div className="flex flex-wrap gap-2 mb-3">
        {/* Language Badge */}
        {book.book_language && (
          <span className="px-2 py-0.5 text-xs font-medium bg-slate-500/15 text-text-secondary border border-slate-500/25 rounded-full whitespace-nowrap flex items-center gap-1">
            <Globe className="w-3 h-3" />
            {book.book_language.toUpperCase()}
          </span>
        )}

        {/* Book Type Badge */}
        {book.book_type && (
          <span className="px-2 py-0.5 text-xs font-medium bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/25 rounded-full whitespace-nowrap flex items-center gap-1">
            <BookOpen className="w-3 h-3" />
            {t(`bookManagement.bookTypes.${book.book_type}`, book.book_type)}
          </span>
        )}

        {/* Mira Cards Badge */}
        {miraBadge && (
          <span className={cn("px-2 py-0.5 text-xs font-medium border rounded-full whitespace-nowrap flex items-center gap-1", miraBadge.bgClass, miraBadge.textClass, miraBadge.borderClass)}>
            <Sparkles className="w-3 h-3" />
            {t('bookManagement.miraCards', 'Mira Cards')}
          </span>
        )}
      </div>

      {/* Last Modified */}
      <div className="text-xs text-text-muted flex items-center gap-1 mb-3">
        <RefreshCw className="w-3.5 h-3.5" />
        <span>{formatRelativeTime(book.last_modified_at, t, i18n.language)}</span>
      </div>

      {/* Continue Button */}
      <Button
        variant="nav"
        size="md"
        onClick={handleContinue}
        fullWidth
      >
        <ArrowRight className="w-4 h-4" />
        <span>{t('common.continue', 'Continue')}</span>
      </Button>
    </div>
  );
}
