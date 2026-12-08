/**
 * BookTypeIndicator Component
 *
 * Displays the selected book type in the whiteboard sidepanel.
 * Shows icon, label, and description for the current book type.
 * Follows the same pattern as UserTypeIndicator for consistency.
 */

import React from 'react';
import { Smile, GraduationCap, BookOpen, HelpCircle, LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { BookType } from '@/shared/config/book-types.config';

interface BookTypeConfig {
  icon: LucideIcon;
  color: string;
  bgColor: string;
  borderColor: string;
}

const BOOK_TYPE_CONFIG: Record<BookType, BookTypeConfig> = {
  [BookType.ChildrensBook]: {
    icon: Smile,
    color: 'text-amber-600 dark:text-amber-400',
    bgColor: 'bg-amber-100 dark:bg-amber-900/30',
    borderColor: 'border-amber-200 dark:border-amber-700',
  },
  [BookType.YoungAdult]: {
    icon: GraduationCap,
    color: 'text-purple-600 dark:text-purple-400',
    bgColor: 'bg-purple-100 dark:bg-purple-900/30',
    borderColor: 'border-purple-200 dark:border-purple-700',
  },
  [BookType.Novel]: {
    icon: BookOpen,
    color: 'text-blue-600 dark:text-blue-400',
    bgColor: 'bg-blue-100 dark:bg-blue-900/30',
    borderColor: 'border-blue-200 dark:border-blue-700',
  },
};

interface BookTypeIndicatorProps {
  bookType: BookType | null | undefined;
  bookLanguage?: 'de' | 'en';
  className?: string;
}

export function BookTypeIndicator({
  bookType,
  bookLanguage,
  className,
}: BookTypeIndicatorProps) {
  const { t } = useTranslation();

  // Handle no book type selected
  if (!bookType) {
    return (
      <div className={cn('p-4', className)}>
        <div className="flex items-center gap-3 p-3 rounded-lg bg-surface/50 border border-border">
          <div className="flex-shrink-0 w-10 h-10 rounded-full bg-highlight flex items-center justify-center">
            <HelpCircle size={20} className="text-text-muted" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-text-muted">
              {t('whiteboard.bookType.notSelected', 'Kein Buchtyp gewählt')}
            </p>
            <p className="text-xs text-text-muted mt-0.5">
              {t('whiteboard.bookType.notSelectedHint', 'Wähle einen Buchtyp im Book Creator')}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const config = BOOK_TYPE_CONFIG[bookType];
  const Icon = config.icon;

  // Get translated label and description
  const label = t(`bookType.types.${bookType}`, bookType);
  const description = t(`bookType.descriptions.${bookType}`, '');

  return (
    <div className={cn('p-4', className)}>
      <div className={cn(
        'flex items-center gap-3 p-3 rounded-lg border',
        config.bgColor,
        config.borderColor
      )}>
        {/* Icon circle */}
        <div className={cn(
          'flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center',
          'bg-panel shadow-sm'
        )}>
          <Icon size={20} className={config.color} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className={cn('text-sm font-semibold', config.color)}>
              {label}
            </span>
            {/* Language badge */}
            {bookLanguage && (
              <span className="px-1.5 py-0.5 text-[10px] font-medium uppercase rounded bg-highlight text-text-secondary">
                {bookLanguage}
              </span>
            )}
          </div>
          {description && (
            <p className="text-xs text-text-secondary mt-0.5 line-clamp-2">
              {description}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default BookTypeIndicator;
