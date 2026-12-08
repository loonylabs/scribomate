'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { motion, type Variants } from 'framer-motion';
import { OfflineBookStatusIcon } from '@/components/pwa/OfflineBookStatusIcon';
import { BookCover, type CoverBook } from '@/components/shared/BookCover';
import { useActivateAndNavigate } from '@/lib/hooks/useActivateAndNavigate';
import { formatRelativeTime } from '@/lib/utils/date';
import type { BookSummary } from '@/lib/services/bookSync.service';
import { cn } from '@/lib/utils/cn';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { useOfflineBookStatus } from '@/lib/hooks/pwa/useOfflineBookStatus';
import { useOfflineReadStatus } from '@/lib/hooks/pwa/useOfflineReadStatus';
import { useToast } from '@/lib/hooks/useToast';
import { usePwaT } from '@/lib/i18n/pwaFallback';

interface AtelierRecentGalleryProps {
  books: BookSummary[];
}

interface RecentBookCardProps {
  book: BookSummary;
  isOnline: boolean;
  typeLabel: string | null;
  lastEdit: string;
  onActivate: () => void;
}

function RecentBookCard({ book, isOnline, typeLabel, lastEdit, onActivate }: RecentBookCardProps) {
  const t = usePwaT();
  const { isDownloaded } = useOfflineBookStatus(book.id);
  const { isReadable } = useOfflineReadStatus(book.id);
  const toast = useToast();
  const blocked = !isOnline && !isDownloaded && !isReadable;
  const coverBook: CoverBook = { id: book.id, title: book.title };

  return (
    <motion.button
      type="button"
      onClick={() => {
        if (blocked) {
          toast.warning(t('pwa.offline.disabled.bookNotDownloaded'));
          return;
        }
        onActivate();
      }}
      aria-disabled={blocked}
      title={blocked ? t('pwa.offline.disabled.bookNotDownloaded') : undefined}
      whileHover={blocked ? undefined : { y: -4, boxShadow: '0 8px 16px -4px rgba(60,40,20,.24)' }}
      whileTap={blocked ? undefined : { scale: 0.97 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className={cn(
        'flex flex-col gap-2 p-2.5 pb-3 text-left w-full h-full',
        'bg-surface border border-border-subtle rounded-[2px]',
        'min-w-0 cursor-pointer transition-all duration-200',
        blocked && 'opacity-50 cursor-not-allowed',
      )}
      style={{ boxShadow: '0 4px 8px -4px rgba(60,40,20,.18)' }}
    >
      <div
        className="relative w-full"
        style={{ aspectRatio: '3 / 4', filter: 'drop-shadow(0 2px 4px rgba(60,40,20,.18))' }}
      >
        <BookCover book={coverBook} />
      </div>
      {typeLabel && (
        <div
          className="font-sans font-bold uppercase text-violet-ink"
          style={{ fontSize: 9, letterSpacing: '0.22em' }}
        >
          {typeLabel}
        </div>
      )}
      <div
        className="font-serif font-medium text-text-primary overflow-hidden flex items-start gap-1.5"
        style={{ fontSize: 14, lineHeight: 1.2, minHeight: 34 }}
      >
        <span
          className="overflow-hidden flex-1"
          style={{
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
          }}
        >
          {book.title}
        </span>
        <OfflineBookStatusIcon bookId={book.id} size="sm" className="shrink-0 mt-0.5" />
      </div>
      {lastEdit && (
        <div
          className="font-serif italic text-text-muted mt-auto"
          style={{ fontSize: 12 }}
        >
          {lastEdit}
        </div>
      )}
    </motion.button>
  );
}


const containerVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring',
      stiffness: 85,
      damping: 14,
    },
  },
};

export function AtelierRecentGallery({ books }: AtelierRecentGalleryProps) {
  const { t, i18n } = useTranslation();
  const { activateAndNavigate } = useActivateAndNavigate();
  const { isOnline } = useOnlineStatus();

  if (books.length === 0) return null;

  return (
    <div className="mx-auto max-w-[480px] px-5">
      <motion.div
        variants={containerVariants}
        initial="hidden"
        whileInView="visible"
        viewport={{ once: true, amount: 0.1 }}
        className="grid grid-cols-3 gap-2"
      >
        {books.map((book) => {
          const typeLabel = book.book_type
            ? t(`bookManagement.bookTypes.${book.book_type}`)
            : null;
          const lastEdit = book.last_modified_at
            ? formatRelativeTime(book.last_modified_at, t, i18n.language)
            : '';

          return (
            <motion.div key={book.id} variants={itemVariants} className="h-full">
              <RecentBookCard
                book={book}
                isOnline={isOnline}
                typeLabel={typeLabel}
                lastEdit={lastEdit}
                onActivate={() => activateAndNavigate(book.id, book)}
              />
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
}
