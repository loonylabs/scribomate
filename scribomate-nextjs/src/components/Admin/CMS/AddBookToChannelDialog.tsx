'use client';

/**
 * Dialog for adding a book to a CMS channel.
 * Shows admin's books, allows locale + slug selection.
 *
 * @since Story cms02: CMS Admin UI
 */

import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  X,
  Search,
  Loader2,
  Book,
  Wand2,
  Volume2,
  Download,
} from 'lucide-react';
import { Button } from '@/components/design-system';
import { cmsService, type AdminBookForSelector } from '@/lib/services/cms.service';
import { generateSlug, isValidSlug } from '@/lib/cms/slug.utils';
import { logger } from '@/lib/logging';
import { cn } from '@/lib/utils';
import type { CmsChannelBookWithDetails } from '@/lib/types/cms.types';

interface AddBookToChannelDialogProps {
  channelId: string;
  channelName: string;
  existingBooks: CmsChannelBookWithDetails[];
  onAdd: (data: {
    bookId: string;
    locale: string;
    slug?: string;
    seoDescription?: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function AddBookToChannelDialog({
  channelId,
  channelName,
  existingBooks,
  onAdd,
  onClose,
}: AddBookToChannelDialogProps) {
  const { t } = useTranslation();

  const [adminBooks, setAdminBooks] = useState<AdminBookForSelector[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Selection state
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [locale, setLocale] = useState('de');
  const [slug, setSlug] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [slugError, setSlugError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        setLoadingBooks(true);
        const books = await cmsService.fetchAdminBooks();
        setAdminBooks(books);
      } catch (err) {
        logger.error('Failed to load admin books', {
          context: 'AddBookToChannelDialog',
          error: err instanceof Error ? err.message : 'Unknown',
        });
      } finally {
        setLoadingBooks(false);
      }
    };
    load();
  }, []);

  // Filter out books already assigned to this channel+locale
  const existingBookLocaleKeys = useMemo(
    () => new Set(existingBooks.map((b) => `${b.bookId}_${b.locale}`)),
    [existingBooks]
  );

  const filteredBooks = useMemo(() => {
    return adminBooks.filter((book) => {
      // Filter by search
      if (
        searchQuery &&
        !book.title.toLowerCase().includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      // Filter out already assigned for current locale
      if (existingBookLocaleKeys.has(`${book.id}_${locale}`)) {
        return false;
      }
      return true;
    });
  }, [adminBooks, searchQuery, locale, existingBookLocaleKeys]);

  const selectedBook = adminBooks.find((b) => b.id === selectedBookId);

  const handleSelectBook = (bookId: string) => {
    setSelectedBookId(bookId);
    const book = adminBooks.find((b) => b.id === bookId);
    if (book) {
      const generated = generateSlug(book.title);
      setSlug(generated);
      setSlugError(null);
    }
  };

  const handleSlugChange = (value: string) => {
    setSlug(value);
    if (value && !isValidSlug(value)) {
      setSlugError(t('admin.cms.slugInvalid', 'Only lowercase letters, numbers, and hyphens'));
    } else {
      setSlugError(null);
    }
  };

  const handleSubmit = async () => {
    if (!selectedBookId || (slug && !isValidSlug(slug))) return;
    try {
      setIsSaving(true);
      await onAdd({
        bookId: selectedBookId,
        locale,
        slug: slug || undefined,
        seoDescription: seoDescription || undefined,
      });
      onClose();
    } catch {
      // Error already handled by the hook
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-panel border border-border rounded-2xl shadow-xl w-full max-w-2xl mx-4 max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="text-lg font-semibold text-text-primary">
            {t('admin.cms.addBook', 'Add Book to Channel')}
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-highlight-hover text-text-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto overflow-x-hidden flex-1 space-y-4">
          {/* Locale Selector */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1">
              {t('admin.cms.locale', 'Language')}
            </label>
            <div className="flex gap-2">
              {['de', 'en'].map((loc) => (
                <button
                  key={loc}
                  onClick={() => setLocale(loc)}
                  className={cn(
                    'px-4 py-2 rounded-lg border text-sm font-medium transition-colors',
                    locale === loc
                      ? 'bg-accent-violet/10 border-accent-violet text-accent-violet'
                      : 'bg-panel border-border text-text-secondary hover:border-accent-violet/50'
                  )}
                >
                  {loc === 'de' ? '🇩🇪 Deutsch' : '🇺🇸 English'}
                </button>
              ))}
            </div>
          </div>

          {/* Book Selector */}
          {!selectedBook ? (
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1">
                {t('admin.cms.selectBook', 'Select Book')}
              </label>
              <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('admin.cms.searchBooks', 'Search by title...')}
                  className="w-full pl-10 pr-3 py-2 text-sm rounded-lg border border-border bg-panel text-text-primary placeholder:text-text-muted"
                />
              </div>
              <div className="border border-border rounded-lg max-h-48 overflow-y-auto">
                {loadingBooks ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-5 h-5 animate-spin text-text-muted" />
                  </div>
                ) : filteredBooks.length === 0 ? (
                  <div className="text-center py-6 text-text-muted text-sm">
                    {t('admin.cms.noBooks', 'No books available')}
                  </div>
                ) : (
                  filteredBooks.map((book) => (
                    <button
                      key={book.id}
                      onClick={() => handleSelectBook(book.id)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-highlight-hover text-left border-b border-border/50 last:border-0 transition-colors"
                    >
                      <Book className="w-4 h-4 text-text-muted shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-text-primary truncate">
                          {book.title}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-text-muted">
                          <span>{book.section_count} sections</span>
                          {book.has_audio && (
                            <span className="flex items-center gap-0.5 text-blue-500">
                              <Volume2 className="w-3 h-3" /> Audio
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Selected Book Summary */}
              <div className="flex items-center gap-3 p-3 bg-surface/50 rounded-lg border border-border/50">
                <Book className="w-5 h-5 text-accent-violet shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-text-primary truncate">
                    {selectedBook.title}
                  </div>
                  <div className="text-xs text-text-muted">
                    {selectedBook.section_count} sections
                    {selectedBook.has_audio && ' • Audio'}
                  </div>
                </div>
                <button
                  onClick={() => {
                    setSelectedBookId(null);
                    setSlug('');
                    setSeoDescription('');
                  }}
                  className="text-xs text-accent-violet hover:underline shrink-0"
                >
                  {t('common.change', 'Change')}
                </button>
              </div>

              {/* Slug Field */}
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  {t('admin.cms.slugLabel', 'URL Slug')}
                </label>
                <p className="text-xs text-text-muted mb-1.5">
                  /channels/{channelName}/
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => handleSlugChange(e.target.value)}
                    placeholder="my-book-title"
                    className={cn(
                      'flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border bg-panel text-text-primary placeholder:text-text-muted',
                      slugError ? 'border-red-500' : 'border-border'
                    )}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const generated = generateSlug(selectedBook.title);
                      setSlug(generated);
                      setSlugError(null);
                    }}
                    title={t('admin.cms.generateSlug', 'Generate from title')}
                  >
                    <Wand2 className="w-4 h-4" />
                  </Button>
                </div>
                {slugError && (
                  <p className="text-xs text-red-500 mt-1">{slugError}</p>
                )}
              </div>

              {/* SEO Description */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-sm font-medium text-text-secondary">
                    {t('admin.cms.seoDescription', 'SEO Description')}
                    <span className="text-text-muted font-normal ml-1">
                      ({t('common.optional', 'optional')})
                    </span>
                  </label>
                  {selectedBook?.seoDescription && (
                    <button
                      type="button"
                      onClick={() => setSeoDescription(selectedBook.seoDescription!)}
                      className="flex items-center gap-1 text-xs text-accent-violet hover:text-accent-violet/80 transition-colors"
                    >
                      <Download className="w-3 h-3" />
                      {t('admin.cms.loadFromExportStudio', 'Load from Export Studio')}
                    </button>
                  )}
                </div>
                <textarea
                  value={seoDescription}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  placeholder={t(
                    'admin.cms.seoDescriptionPlaceholder',
                    'Meta description for search engines (150-160 chars ideal)'
                  )}
                  rows={3}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-panel text-text-primary placeholder:text-text-muted resize-none"
                />
                <p className={cn('text-xs mt-1', seoDescription.length > 160 ? 'text-amber-500' : 'text-text-muted')}>
                  {seoDescription.length} characters
                  {seoDescription.length > 160 && ' · Google truncates at ~160'}
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 p-4 border-t border-border">
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="cta"
            size="sm"
            onClick={handleSubmit}
            disabled={!selectedBookId || isSaving || !!slugError}
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              t('admin.cms.addBook', 'Add Book')
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
