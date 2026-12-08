'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { BookSyncService, type BookSummary } from '@/lib/services/bookSync.service';
import type { BookLanguage, SeoKeywordSelection } from '@/types/ScribomateBookData';
import { useToast } from '@/lib/hooks/useToast';
import { Button } from '@/components/design-system';
import { BookTypeSelector } from '@/components/shared/BookTypeSelector';
import { BookType, type BookType as BookTypeValue } from '@/shared/config/book-types.config';
import { logger } from '@/lib/logging';
import { SeoKeywordSelector } from './SeoKeywordSelector';

interface PlotFormDialogProps {
  mode: 'create' | 'edit';
  book?: BookSummary;
  allTags?: string[];
  totalBooks?: number;
  currentPosition?: number; // 1-based display position
  onPositionChange?: (newIndex: number) => Promise<void>; // 0-based index
  onClose: () => void;
  onSaved: () => void;
}

export const PlotFormDialog: React.FC<PlotFormDialogProps> = ({
  mode,
  book,
  allTags = [],
  totalBooks,
  currentPosition,
  onPositionChange,
  onClose,
  onSaved,
}) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();

  const [title, setTitle] = useState(book?.title || '');
  const [bookType, setBookType] = useState<BookTypeValue | null>(
    (book?.book_type as BookTypeValue) ?? null
  );
  const [genre, setGenre] = useState(book?.genre_name || '');
  const [audience, setAudience] = useState(book?.audience_description || '');
  const [description, setDescription] = useState(book?.description || '');
  const [notes, setNotes] = useState(book?.notes || '');
  const [tags, setTags] = useState<string[]>(book?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [position, setPosition] = useState(currentPosition ?? 1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [seoKeywords, setSeoKeywords] = useState<SeoKeywordSelection | undefined>(undefined);

  const isEdit = mode === 'edit';
  const bookLanguage: BookLanguage =
    i18n.language?.toLowerCase().startsWith('de') ? 'de' : 'en';

  // Edit mode only: lazy-fetch full book_data so we can pre-fill SEO keywords.
  // BookSummary (which the list passes in) intentionally omits the JSONB blob
  // for list performance. If this becomes a hot path we can surface a
  // dedicated seo_keywords column on BookSummary — for now a single fetch on
  // dialog open is cheap enough.
  useEffect(() => {
    if (!isEdit || !book?.id) return;
    let cancelled = false;
    BookSyncService.fetchBook(book.id)
      .then((full) => {
        if (cancelled) return;
        const loaded = full.book_data?.book?.seoKeywords;
        if (loaded) setSeoKeywords(loaded);
      })
      .catch((err) => {
        logger.warn('Failed to load SEO keywords for plot edit', {
          context: 'PlotFormDialog',
          metadata: { bookId: book.id, error: String(err) },
        });
      });
    return () => {
      cancelled = true;
    };
  }, [isEdit, book?.id]);

  const addTag = (value: string) => {
    const tag = value.trim().toLowerCase();
    if (!tag) return;
    if (tags.length >= 10) {
      toast.error(t('plotManagement.form.tagsMax', 'Maximum 10 tags'));
      return;
    }
    if (tags.includes(tag)) {
      toast.error(t('plotManagement.form.tagExists', 'Tag already exists'));
      return;
    }
    setTags((prev) => [...prev, tag]);
    setTagInput('');
  };

  const removeTag = (tagToRemove: string) => {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      toast.error(t('plotManagement.form.titleRequired', 'Title is required'));
      return;
    }

    try {
      setIsSubmitting(true);

      if (isEdit && book) {
        await BookSyncService.updatePlotDetails(book.id, {
          title: title.trim(),
          genre: genre.trim(),
          audience: audience.trim(),
          description: description.trim(),
          notes: notes.trim(),
          bookType: bookType ?? undefined,
          seoKeywords: seoKeywords ?? null,
        });
        await BookSyncService.updateBookTags(book.id, tags);

        // Reorder if position changed
        if (onPositionChange && currentPosition && position !== currentPosition) {
          await onPositionChange(position - 1); // Convert 1-based → 0-based
        }

        toast.success(t('plotManagement.form.editSuccess', 'Changes saved'));
      } else {
        const bookData: Record<string, unknown> = {
          book: {
            language: bookLanguage,
            ...(bookType ? { bookType } : {}),
            ...(seoKeywords ? { seoKeywords } : {}),
          },
          plotManagement: {
            ...(genre.trim() ? { genre: genre.trim() } : {}),
            ...(audience.trim() ? { audience: audience.trim() } : {}),
            ...(description.trim() ? { description: description.trim() } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
          },
        };

        await BookSyncService.createBook(
          title.trim(),
          bookData,
          {},
          undefined,
          'idea',
          tags.length > 0 ? tags : undefined
        );
        toast.success(t('plotManagement.form.createSuccess', 'Idea created'));
      }

      onSaved();
    } catch (error) {
      logger.error(`Failed to ${mode} plot`, { context: 'PlotFormDialog', error: String(error) });
      toast.error(
        isEdit
          ? t('plotManagement.form.editError', 'Failed to save changes')
          : t('plotManagement.form.createError', 'Failed to create idea')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-panel rounded-2xl shadow-2xl flex flex-col animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h2 className="text-xl font-bold text-text-primary">
            {isEdit
              ? t('plotManagement.form.editTitle', 'Edit Idea')
              : t('plotManagement.form.createTitle', 'New Idea')}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-highlight-hover transition-colors">
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Form */}
        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* Title (required) */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              {t('plotManagement.form.titleLabel', 'Title')} *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('plotManagement.form.titlePlaceholder', 'Your book title...')}
              className="w-full px-4 py-2.5 border-2 border-border rounded-xl bg-panel text-text-primary placeholder-text-muted focus:outline-none focus:border-violet-500 transition-colors"
              autoFocus
              disabled={isSubmitting}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) handleSubmit();
                if (e.key === 'Escape') onClose();
              }}
            />
          </div>

          {/* Position (edit mode only) */}
          {isEdit && totalBooks != null && totalBooks > 1 && (
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                {t('plotManagement.form.positionLabel', 'Position')}
                <span className="ml-2 text-xs text-text-muted font-normal">
                  ({t('plotManagement.form.positionHint', '{{current}} of {{total}}', { current: position, total: totalBooks })})
                </span>
              </label>
              <input
                type="number"
                value={position}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!isNaN(v)) setPosition(Math.max(1, Math.min(totalBooks, v)));
                }}
                min={1}
                max={totalBooks}
                className="w-24 px-4 py-2.5 border-2 border-border rounded-xl bg-panel text-text-primary focus:outline-none focus:border-violet-500 transition-colors"
                disabled={isSubmitting}
              />
            </div>
          )}

          {/* Book Type */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              {t('plotManagement.form.bookTypeLabel', 'Book Type')}
            </label>
            <BookTypeSelector
              selected={bookType}
              onSelect={setBookType}
              disabled={isSubmitting}
            />
          </div>

          {/* Genre */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              {t('plotManagement.form.genreLabel', 'Genre')}
            </label>
            <input
              type="text"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              placeholder={t('plotManagement.form.genrePlaceholder', 'e.g. Fantasy, Sci-Fi, Romance...')}
              className="w-full px-4 py-2.5 border-2 border-border rounded-xl bg-panel text-text-primary placeholder-text-muted focus:outline-none focus:border-violet-500 transition-colors"
              disabled={isSubmitting}
            />
          </div>

          {/* Audience */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              {t('plotManagement.form.audienceLabel', 'Target Audience')}
            </label>
            <input
              type="text"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder={t('plotManagement.form.audiencePlaceholder', 'e.g. Children 6-10, Young Adults...')}
              className="w-full px-4 py-2.5 border-2 border-border rounded-xl bg-panel text-text-primary placeholder-text-muted focus:outline-none focus:border-violet-500 transition-colors"
              disabled={isSubmitting}
            />
          </div>

          {/* SEO Keywords (Story kwi03) */}
          <SeoKeywordSelector
            value={seoKeywords}
            onChange={setSeoKeywords}
            bookType={bookType}
            language={bookLanguage}
          />

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              {t('plotManagement.form.descriptionLabel', 'Short Description')}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('plotManagement.form.descriptionPlaceholder', 'What is this story about?')}
              rows={3}
              className="w-full px-4 py-2.5 border-2 border-border rounded-xl bg-panel text-text-primary placeholder-text-muted focus:outline-none focus:border-violet-500 transition-colors resize-none"
              disabled={isSubmitting}
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              {t('plotManagement.form.notesLabel', 'Notes')}
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('plotManagement.form.notesPlaceholder', 'Any additional ideas, themes, or notes...')}
              rows={3}
              className="w-full px-4 py-2.5 border-2 border-border rounded-xl bg-panel text-text-primary placeholder-text-muted focus:outline-none focus:border-violet-500 transition-colors resize-none"
              disabled={isSubmitting}
            />
          </div>

          {/* Tags */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              {t('plotManagement.form.tagsLabel', 'Tags')}
              <span className="ml-2 text-xs text-text-muted font-normal">({tags.length}/10)</span>
            </label>
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-violet-500/15 text-violet-600 dark:text-violet-400 border border-violet-500/25 rounded-full"
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      className="ml-0.5 hover:opacity-70"
                      disabled={isSubmitting}
                    >
                      &times;
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="relative">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag(tagInput);
                  }
                }}
                placeholder={t('plotManagement.form.tagsPlaceholder', 'Type a tag and press Enter...')}
                className="w-full px-4 py-2.5 border-2 border-border rounded-xl bg-panel text-text-primary placeholder-text-muted focus:outline-none focus:border-violet-500 transition-colors"
                disabled={isSubmitting || tags.length >= 10}
                maxLength={50}
                list="tag-suggestions"
              />
              {allTags.length > 0 && (
                <datalist id="tag-suggestions">
                  {allTags
                    .filter((t) => !tags.includes(t))
                    .map((tag) => (
                      <option key={tag} value={tag} />
                    ))}
                </datalist>
              )}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3 px-6 py-4 border-t border-border">
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1"
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="cta"
            size="md"
            onClick={handleSubmit}
            disabled={isSubmitting || !title.trim()}
            isLoading={isSubmitting}
            className="flex-1"
          >
            {isSubmitting
              ? (isEdit
                  ? t('plotManagement.form.saving', 'Saving...')
                  : t('plotManagement.form.creating', 'Creating...'))
              : (isEdit
                  ? t('plotManagement.form.save', 'Save Changes')
                  : t('plotManagement.form.create', 'Create Idea'))}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
};
