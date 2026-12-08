'use client';

/**
 * BookFilter Component
 *
 * Dropdown filter for selecting a specific book or showing all images.
 *
 * @since Image Lifecycle Management Feature
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Book, ChevronDown, X } from 'lucide-react';
import type { BookSummary } from '@/lib/api/schemas/settings.schema';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';

export interface BookFilterProps {
  /** Available books with image counts */
  books: BookSummary[];
  /** Currently selected book ID (null = all books) */
  selectedBookId: string | null;
  /** Called when selection changes */
  onSelect: (bookId: string | null) => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * BookFilter provides a dropdown to filter images by book
 */
export function BookFilter({
  books,
  selectedBookId,
  onSelect,
  className,
}: BookFilterProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Find selected book
  const selectedBook = books.find((b) => b.id === selectedBookId);

  // Calculate total images
  const totalImages = books.reduce((sum, b) => sum + b.imageCount, 0);

  return (
    <div ref={dropdownRef} className={cn('relative', className)}>
      {/* Trigger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'flex items-center gap-2 px-3 py-2 rounded-lg border transition-all',
          'bg-panel border-border hover:border-violet-500/30',
          isOpen && 'border-violet-500/50'
        )}
      >
        <Book className="w-4 h-4 text-text-muted" />
        <span className="text-sm text-text-primary">
          {selectedBook
            ? selectedBook.title
            : t('settings.images.allBooks', 'All Books')}
        </span>
        <span className="text-xs text-text-muted px-1.5 py-0.5 bg-highlight rounded">
          {selectedBook ? selectedBook.imageCount : totalImages}
        </span>
        <ChevronDown
          className={cn(
            'w-4 h-4 text-text-muted transition-transform',
            isOpen && 'rotate-180'
          )}
        />
      </button>

      {/* Clear Button (when book is selected) */}
      {selectedBookId && (
        <RichTooltip content={t('settings.images.clearFilter', 'Clear filter')} size="compact">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSelect(null);
            }}
            className="absolute right-10 top-1/2 -translate-y-1/2 p-1 text-text-muted hover:text-text-primary"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </RichTooltip>
      )}

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute top-full left-0 mt-1 w-64 max-h-80 overflow-y-auto bg-panel border border-border rounded-lg shadow-xl z-50">
          {/* All Books Option */}
          <button
            onClick={() => {
              onSelect(null);
              setIsOpen(false);
            }}
            className={cn(
              'w-full flex items-center justify-between px-3 py-2.5 text-left hover:bg-highlight transition-colors',
              !selectedBookId && 'bg-violet-500/10'
            )}
          >
            <span className="text-sm text-text-primary">
              {t('settings.images.allBooks', 'All Books')}
            </span>
            <span className="text-xs text-text-muted px-1.5 py-0.5 bg-highlight rounded">
              {totalImages}
            </span>
          </button>

          {/* Divider */}
          {books.length > 0 && <div className="h-px bg-border mx-2" />}

          {/* Book List */}
          {books.map((book) => (
            <button
              key={book.id}
              onClick={() => {
                onSelect(book.id);
                setIsOpen(false);
              }}
              className={cn(
                'w-full flex items-center justify-between px-3 py-2.5 text-left hover:bg-highlight transition-colors',
                selectedBookId === book.id && 'bg-violet-500/10'
              )}
            >
              <span className="text-sm text-text-primary truncate flex-1 mr-2">
                {book.title || t('settings.images.untitled', 'Untitled')}
              </span>
              <span className="text-xs text-text-muted px-1.5 py-0.5 bg-highlight rounded flex-shrink-0">
                {book.imageCount}
              </span>
            </button>
          ))}

          {/* Empty State */}
          {books.length === 0 && (
            <div className="px-3 py-4 text-center text-sm text-text-muted">
              {t('settings.images.noBooks', 'No books with images')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default BookFilter;
