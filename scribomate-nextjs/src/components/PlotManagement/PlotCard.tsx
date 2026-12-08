'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  GripVertical,
  Trash2,
  Pencil,
  BookOpen,
  Play,
  RotateCcw,
  Check,
  ChevronDown,
  Globe,
} from 'lucide-react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { BookSummary } from '@/lib/services/bookSync.service';
import type { BookStatus } from '@/lib/api/schemas/books.schema';
import { cn } from '@/lib/utils';
import { getCreationModeBadge, getWhiteboardStatusBadge, isMiraCardsBook } from '@/lib/utils/bookDisplay';
import { Button } from '@/components/design-system';
import { CollectionQuickAssign } from './CollectionQuickAssign';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { IntelligenceTooltipContent } from '@/components/whiteboard/StoryIntelligencePanel';

interface PlotCardProps {
  book: BookSummary;
  onStatusChange: (bookId: string, status: BookStatus) => void;
  onStartWriting: (bookId: string) => void;
  onOpen: (bookId: string) => void;
  onDelete: (bookId: string, title: string) => void;
  onEdit: (bookId: string) => void;
  isDragEnabled: boolean;
  collections?: import('@/types/collection.types').CollectionWithItemCount[];
  bookCollectionIds?: string[];
  onCollectionToggle?: (collectionId: string, bookId: string) => void;
}

const STATUS_STYLES: Record<BookStatus, { bg: string; text: string; label: string }> = {
  idea: {
    bg: 'bg-amber-500/15 border-amber-500/25',
    text: 'text-amber-600 dark:text-amber-400',
    label: 'Idea',
  },
  in_progress: {
    bg: 'bg-blue-500/15 border-blue-500/25',
    text: 'text-blue-600 dark:text-blue-400',
    label: 'In Progress',
  },
  completed: {
    bg: 'bg-green-500/15 border-green-500/25',
    text: 'text-green-600 dark:text-green-400',
    label: 'Completed',
  },
  published: {
    bg: 'bg-emerald-500/15 border-emerald-500/25',
    text: 'text-emerald-600 dark:text-emerald-400',
    label: 'Published',
  },
};

export const PlotCard: React.FC<PlotCardProps> = ({
  book,
  onStatusChange,
  onStartWriting,
  onOpen,
  onDelete,
  onEdit,
  isDragEnabled,
  collections,
  bookCollectionIds,
  onCollectionToggle,
}) => {
  const { t, i18n } = useTranslation();
  const [showStatusMenu, setShowStatusMenu] = useState(false);

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: book.id, disabled: !isDragEnabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const statusStyle = STATUS_STYLES[book.status];
  const creationModeBadge = getCreationModeBadge(book);
  const wbStatusBadge = getWhiteboardStatusBadge(book);

  const handleStatusSelect = (newStatus: BookStatus) => {
    setShowStatusMenu(false);
    if (newStatus !== book.status) {
      onStatusChange(book.id, newStatus);
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'p-4 rounded-xl border-2 border-border bg-panel transition-all',
        isDragging && 'opacity-50 shadow-2xl z-50'
      )}
    >
      <div className="flex items-start gap-3">
        {/* Drag Handle */}
        {isDragEnabled && (
          <button
            {...attributes}
            {...listeners}
            className="mt-1 p-1 rounded text-text-muted hover:text-text-secondary cursor-grab active:cursor-grabbing"
            aria-label="Drag to reorder"
          >
            <GripVertical className="w-5 h-5" />
          </button>
        )}

        {/* Content */}
        <div className="flex-1 min-w-0">
          {/* Title Row */}
          <div className="flex items-center gap-3 mb-2">
            <h3 className="text-lg font-semibold text-text-primary truncate flex-1">
              {book.title || t('plotManagement.untitled', 'Untitled')}
            </h3>

            {/* Story Intelligence Rating Badge */}
            {book.story_intelligence && (
              <RichTooltip
                content={<IntelligenceTooltipContent data={book.story_intelligence} isEn={i18n.language === 'en'} />}
                position="top"
                className="w-72 max-w-72"
              >
                <span className={cn(
                  'flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-bold whitespace-nowrap cursor-default shrink-0',
                  'bg-violet-500/10 border-violet-500/25 text-violet-600 dark:text-violet-400',
                )}>
                  ★ {book.story_intelligence.overallRating}<span className="font-normal opacity-60">/10</span>
                </span>
              </RichTooltip>
            )}

            {/* Status Badge Dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowStatusMenu(!showStatusMenu)}
                className={cn(
                  'flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-full border whitespace-nowrap transition-all',
                  statusStyle.bg,
                  statusStyle.text
                )}
              >
                {t(`plotManagement.status.${book.status}`, statusStyle.label)}
                <ChevronDown className="w-3 h-3" />
              </button>

              {showStatusMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowStatusMenu(false)} />
                  <div className="absolute right-0 top-full mt-1 z-50 bg-panel border border-border rounded-lg shadow-xl py-1 min-w-[140px]">
                    {(Object.keys(STATUS_STYLES) as BookStatus[]).map((status) => {
                      const s = STATUS_STYLES[status];
                      return (
                        <button
                          key={status}
                          onClick={() => handleStatusSelect(status)}
                          className={cn(
                            'w-full text-left px-3 py-2 text-sm hover:bg-highlight-hover transition-colors flex items-center gap-2',
                            book.status === status && 'font-bold'
                          )}
                        >
                          <span className={cn('w-2 h-2 rounded-full', s.bg.replace('/15', ''), s.text)} />
                          {t(`plotManagement.status.${status}`, s.label)}
                          {book.status === status && <Check className="w-3 h-3 ml-auto" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Description Snippet */}
          {book.description && (
            <p className="text-sm text-text-secondary mb-3 line-clamp-2">
              {book.description}
            </p>
          )}

          {/* Metadata Badges */}
          <div className="flex flex-wrap gap-2 mb-3">
            {book.book_language && (
              <span className="px-2 py-0.5 text-xs font-medium bg-slate-500/15 text-text-secondary border border-slate-500/25 rounded-full">
                {book.book_language.toUpperCase()}
              </span>
            )}
            {book.genre_name && (
              <span className="px-2 py-0.5 text-xs font-medium bg-purple-500/15 text-purple-600 dark:text-purple-400 border border-purple-500/25 rounded-full">
                {book.genre_name}
              </span>
            )}
            {book.audience_description && (
              <span className="px-2 py-0.5 text-xs font-medium bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/25 rounded-full">
                {book.audience_description}
              </span>
            )}
            {book.book_type && (
              <span className="px-2 py-0.5 text-xs font-medium bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/25 rounded-full">
                {t(`bookManagement.bookTypes.${book.book_type}`, book.book_type)}
              </span>
            )}
            {creationModeBadge && !isMiraCardsBook(book) && (
              <span className={cn(
                "px-2 py-0.5 text-xs font-medium border rounded-full",
                creationModeBadge.bgClass, creationModeBadge.textClass, creationModeBadge.borderClass
              )}>
                {creationModeBadge.label}
              </span>
            )}
            {wbStatusBadge && (
              <span className={cn(
                "px-2 py-0.5 text-xs font-medium border rounded-full",
                wbStatusBadge.bgClass, wbStatusBadge.textClass, wbStatusBadge.borderClass
              )}>
                {t(wbStatusBadge.labelKey, wbStatusBadge.fallbackLabel)}
              </span>
            )}
            {book.tags?.map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 text-xs font-medium bg-violet-500/15 text-violet-600 dark:text-violet-400 border border-violet-500/25 rounded-full"
              >
                #{tag}
              </span>
            ))}
            {book.section_count > 0 && (
              <span className="px-2 py-0.5 text-xs font-medium bg-slate-500/10 text-text-muted border border-slate-500/20 rounded-full">
                {book.section_count} {t('plotManagement.sections', 'sections')}
              </span>
            )}
            {book.total_word_count > 0 && (
              <span className="px-2 py-0.5 text-xs font-medium bg-slate-500/10 text-text-muted border border-slate-500/20 rounded-full">
                {book.total_word_count.toLocaleString()} {t('plotManagement.words', 'words')}
              </span>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {/* Left: workflow actions */}
            <div className="flex gap-2 flex-wrap flex-1">
              {book.status === 'idea' && (
                <Button
                  variant="cta"
                  size="sm"
                  onClick={() => onStartWriting(book.id)}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t('plotManagement.startWriting', 'Start Writing')}</span>
                </Button>
              )}

              {book.status !== 'idea' && (
                <Button
                  variant="nav"
                  size="sm"
                  onClick={() => onOpen(book.id)}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{t('plotManagement.open', 'Open')}</span>
                </Button>
              )}

              {collections && collections.length > 0 && onCollectionToggle && (
                <CollectionQuickAssign
                  bookId={book.id}
                  collections={collections}
                  bookCollectionIds={bookCollectionIds || []}
                  onToggle={onCollectionToggle}
                />
              )}
            </div>

            {/* Right: edit & delete */}
            <div className="flex gap-2 shrink-0">
              <Button
                variant="primary"
                size="sm"
                onClick={() => onEdit(book.id)}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{t('plotManagement.edit', 'Edit')}</span>
              </Button>

              <Button
                variant="danger"
                size="sm"
                onClick={() => onDelete(book.id, book.title)}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
