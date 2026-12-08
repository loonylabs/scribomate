'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2, Bot } from 'lucide-react';
import { BookSyncService, BookSummary } from '@/lib/services/bookSync.service';
import type { BookLanguage } from '@/types/ScribomateBookData';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useDeletePreview } from '@/lib/contexts/DeletePreviewContext';
import { useActivateAndNavigate } from '@/lib/hooks/useActivateAndNavigate';
import { useToast } from '@/lib/hooks/useToast';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { useOfflineBookStatus } from '@/lib/hooks/pwa/useOfflineBookStatus';
import { useOfflineReadStatus } from '@/lib/hooks/pwa/useOfflineReadStatus';
import { cn } from '@/lib/utils';
import { fetchCreditsByBook } from '@/lib/services/credits/creditsUsage.service';
import { useAITitleGeneration } from '@/lib/hooks/useAITitleGeneration';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { AISuggestionDisplay } from './AISuggestionDisplay';
import { Button } from '@/components/design-system';
import { BookCover, type CoverBook } from '@/components/shared/BookCover';
import { InkLink } from '@/design-system/atelier';
import { OfflineBookStatusIcon } from '@/components/pwa/OfflineBookStatusIcon';
import { usePwaT } from '@/lib/i18n/pwaFallback';
import { logger } from '@/lib/logging';

// =============================================================================
// Creation Mode Filter
// =============================================================================

export interface BookManagementDialogProps {
  visible: boolean;
  onClose: () => void;
  /**
   * Called when a book is selected via the CTA button.
   * If provided, overrides the default 'switch book' behavior.
   * Receives both the bookId and the full BookSummary for routing decisions.
   */
  onBookSelected?: (bookId: string, book?: BookSummary) => void;
  /**
   * Text for the CTA button in each book entry.
   * Defaults to 'bookManagement.switch' if not provided.
   */
  ctaButtonText?: string;
  /**
   * Called when a new book is successfully created.
   * Provides the ID of the newly created book.
   */
  onBookCreated?: (bookId: string) => void;
  /**
   * If true, the CTA button will be hidden for the currently active book.
   * Defaults to true.
   */
  hideCtaButtonForActiveBook?: boolean;
}

/**
 * Per-row CTA InkLink — encapsulates the offline-aware availability checks
 * so we can call useOfflineBookStatus + useOfflineReadStatus per book
 * without violating rules-of-hooks inside the books.map() loop.
 *
 * Behaviour:
 *   - online: normal click, no visual change
 *   - offline + isReadable (book was opened online before): normal click —
 *     the Reader page loads from SW-cached /api/books/[id]
 *   - offline + isDownloaded (explicit audio download): normal click — the
 *     audio player works with the bundled blobs
 *   - offline + neither: visually disabled, click → toast hint
 */
const BookCtaInkLink: React.FC<{
  bookId: string;
  isOnline: boolean;
  ctaButtonText: React.ReactNode;
  notDownloadedTooltip: string;
  onClick: () => void;
  onBlocked: () => void;
}> = ({ bookId, isOnline, ctaButtonText, notDownloadedTooltip, onClick, onBlocked }) => {
  const { isDownloaded } = useOfflineBookStatus(bookId);
  const { isReadable } = useOfflineReadStatus(bookId);
  const blocked = !isOnline && !isDownloaded && !isReadable;
  return (
    <InkLink
      size="sm"
      className={blocked ? 'opacity-50 cursor-not-allowed' : undefined}
      ariaLabel={blocked ? notDownloadedTooltip : undefined}
      onClick={() => {
        if (blocked) {
          onBlocked();
          return;
        }
        onClick();
      }}
    >
      {ctaButtonText}
    </InkLink>
  );
};

export const BookManagementDialog: React.FC<BookManagementDialogProps> = ({
  visible,
  onClose,
  onBookSelected,
  ctaButtonText,
  onBookCreated,
  hideCtaButtonForActiveBook = true,
}) => {
  const { t, i18n } = useTranslation();
  const tPwa = usePwaT();
  const router = useRouter();
  const toast = useToast();
  const { isAuthenticated } = useAuth();
  const { activateBook } = useActivateAndNavigate();
  const { showDeletePreview } = useDeletePreview();
  const { isOnline } = useOnlineStatus();

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [deletingBookId, setDeletingBookId] = useState<string | null>(null);
  const [creditsMap, setCreditsMap] = useState<Record<string, number>>({});
  const [loadingCredits, setLoadingCredits] = useState(false);
  const [creditsError, setCreditsError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedBookId, setExpandedBookId] = useState<string | null>(null);
  // Slide-up/down animation: shouldRender stays true until the exit animation is done,
  // isOpen triggers the translate transition (translateY(100%) ⇄ translateY(0)).
  const [shouldRender, setShouldRender] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  // Desktop from the lg breakpoint (1024 px) → classic centered modal,
  // below that a mobile bottom sheet. Both shells render the same innerContent.
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  // Swipe-to-dismiss: dragOffsetY = current downward offset (px).
  // isDragging disables the CSS transition during active finger movement
  // so the sheet follows the finger 1:1. On release the transition takes
  // over again (snap back to 0 or slide down off-screen).
  const [dragOffsetY, setDragOffsetY] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const { aiSuggestion, isGeneratingTitle, generateAITitle, clearSuggestion } = useAITitleGeneration();

  // Date formatting helper
  const formatDate = (dateString: string | null | undefined): string => {
    if (!dateString) return t('bookManagement.dateUnknown');

    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) {
        return t('bookManagement.dateInvalid');
      }

      return date.toLocaleString(i18n.language, {
        dateStyle: 'medium',
        timeStyle: 'short'
      });
    } catch {
      return t('bookManagement.dateInvalid');
    }
  };

  // Filter and sort books by last modified (newest first)
  const filteredAndSortedBooks = useMemo(() => {
    let filtered = books;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      filtered = filtered.filter(book => book.title.toLowerCase().includes(q));
    }
    return [...filtered].sort((a, b) => {
      const dateA = new Date(a.last_modified_at || a.created_at || 0);
      const dateB = new Date(b.last_modified_at || b.created_at || 0);
      return dateB.getTime() - dateA.getTime();
    });
  }, [books, searchQuery]);

  // Load books
  const loadBooks = useCallback(async () => {
    if (!isAuthenticated) return;

    try {
      setIsLoading(true);
      // Only show books the user is actively working on (not ideas or completed)
      const fetchedBooks = await BookSyncService.fetchBooks('in_progress');
      setBooks(fetchedBooks);
    } catch (error) {
      logger.error('Failed to load books', { context: 'BookManagementDialog', error: String(error) });
      toast.error(t('bookManagement.loadError'));
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  useEffect(() => {
    if (visible) {
      loadBooks();
      // Load credits when dialog opens
      const loadCredits = async () => {
        setLoadingCredits(true);
        setCreditsError(false);
        try {
          const credits = await fetchCreditsByBook();
          setCreditsMap(credits);
        } catch (error) {
          logger.error('Failed to load credits', { context: 'BookManagementDialog', error: String(error) });
          setCreditsError(true);
          setCreditsMap({});
        } finally {
          setLoadingCredits(false);
        }
      };
      loadCredits();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  // Slide-up/down animation:
  // - visible→true:  mount immediately (shouldRender=true), then next frame isOpen=true → transition in
  // - visible→false: isOpen=false immediately (transition out), after the duration shouldRender=false → unmount
  useEffect(() => {
    if (visible) {
      setDragOffsetY(null);
      setIsDragging(false);
      setShouldRender(true);
      // Double rAF: first the DOM mounts with translateY(100%),
      // then we trigger the transition to translateY(0).
      const id = requestAnimationFrame(() => {
        const id2 = requestAnimationFrame(() => setIsOpen(true));
        return () => cancelAnimationFrame(id2);
      });
      return () => cancelAnimationFrame(id);
    }
    setIsOpen(false);
    const t = setTimeout(() => setShouldRender(false), 280);
    return () => clearTimeout(t);
  }, [visible]);

  // Swipe-to-dismiss: native touch listener with passive:false so we can
  // preventDefault touchmove (prevents body scroll/pull-to-refresh during
  // the drag). React synthetic events do not allow that, hence a direct
  // addEventListener on the sheet element.
  // Drag is ONLY active when the touch starts above the scrollable list
  // (drag handle / header / search bar). Touches in the list or the bottom
  // CTA card keep their default behaviour (scroll / click).
  useEffect(() => {
    if (isDesktop) return;
    const sheet = sheetRef.current;
    if (!sheet || !shouldRender) return;

    let startY: number | null = null;
    let dragAllowed = false;
    let dragging = false;
    let currentDelta = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      startY = e.touches[0].clientY;
      const listTop = listRef.current?.getBoundingClientRect().top ?? Infinity;
      dragAllowed = startY < listTop;
      dragging = false;
      currentDelta = 0;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (startY === null || !dragAllowed || e.touches.length !== 1) return;
      const deltaY = e.touches[0].clientY - startY;
      if (deltaY < 0) return;
      if (!dragging) {
        dragging = true;
        setIsDragging(true);
      }
      currentDelta = deltaY;
      e.preventDefault();
      setDragOffsetY(deltaY);
    };

    const onTouchEnd = () => {
      if (!dragging) {
        startY = null;
        return;
      }
      const sheetHeight = sheet.getBoundingClientRect().height;
      const DISMISS_THRESHOLD = 100;
      setIsDragging(false);
      if (currentDelta > DISMISS_THRESHOLD) {
        // Slide off-screen via the now re-enabled CSS transition,
        // then trigger onClose → parent sets visible=false → unmount after 280ms.
        setDragOffsetY(sheetHeight);
        onClose();
      } else {
        setDragOffsetY(null);
      }
      startY = null;
      dragAllowed = false;
      dragging = false;
      currentDelta = 0;
    };

    sheet.addEventListener('touchstart', onTouchStart, { passive: true });
    sheet.addEventListener('touchmove', onTouchMove, { passive: false });
    sheet.addEventListener('touchend', onTouchEnd);
    sheet.addEventListener('touchcancel', onTouchEnd);

    return () => {
      sheet.removeEventListener('touchstart', onTouchStart);
      sheet.removeEventListener('touchmove', onTouchMove);
      sheet.removeEventListener('touchend', onTouchEnd);
      sheet.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [shouldRender, onClose, isDesktop]);

  // Create new book
  const handleCreateBook = async () => {
    if (!isOnline) {
      toast.warning(tPwa('pwa.offline.toast.mutationBlocked'));
      return;
    }
    if (!newBookTitle.trim()) {
      toast.error(t('bookManagement.titleEmptyError'));
      return;
    }

    try {
      setIsLoading(true);
      // Detect book language from i18n (en/de)
      const bookLanguage: BookLanguage = i18n.language?.toLowerCase().startsWith('de') ? 'de' : 'en';
      const createdBook = await BookSyncService.createBook(
        newBookTitle,
        { book: { language: bookLanguage } },
        {}
      );
      await BookSyncService.activateBook(createdBook.id);

      setNewBookTitle('');
      setShowCreateForm(false);
      await loadBooks();

      if (onBookCreated) {
        onBookCreated(createdBook.id);
      } else {
        // New books always start at mode-type-selection so the user picks
        // book type + creation mode. The pre-created bookId is passed as query
        // so mode-type-selection updates instead of creating a duplicate.
        onClose();
        router.push(`/mode-type-selection?bookId=${createdBook.id}`);
      }

    } catch (error) {
      logger.error('Failed to create book', { context: 'BookManagementDialog', error: String(error) });
      toast.error(t('bookManagement.createError'));
    } finally {
      setIsLoading(false);
    }
  };

  // Switch to a different book
  const handleSwitchBook = async (bookId: string) => {
    try {
      setIsLoading(true);

      await activateBook(bookId);
      await loadBooks();

      toast.success(t('bookManagement.switchSuccess'));
      onClose();

    } catch (error) {
      logger.error('Failed to switch book', { context: 'BookManagementDialog', error: String(error) });
      // Offline-cases get the dedicated PWA toast (network failure OR
      // offline-and-not-downloaded). All other failures use the generic
      // "switch failed" message.
      if (error instanceof Error && error.message === 'OFFLINE_NOT_DOWNLOADED') {
        toast.warning(tPwa('pwa.offline.disabled.bookNotDownloaded'));
      } else if (
        error instanceof TypeError ||
        (error instanceof Error && /failed to fetch|networkerror/i.test(error.message))
      ) {
        toast.warning(tPwa('pwa.offline.toast.mutationBlocked'));
      } else {
        toast.error(t('bookManagement.switchError'));
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Handler for CTA button click
  const handleCtaClick = async (bookId: string) => {
    if (onBookSelected) {
      // Pass both bookId and full BookSummary for routing decisions
      const book = books.find(b => b.id === bookId);
      onBookSelected(bookId, book);
    } else {
      await handleSwitchBook(bookId);
    }
  };

  // Rename book
  const handleRenameBook = async (bookId: string) => {
    if (!isOnline) {
      toast.warning(tPwa('pwa.offline.toast.mutationBlocked'));
      return;
    }
    if (!editingTitle.trim()) {
      toast.error(t('bookManagement.renameEmptyError'));
      return;
    }

    try {
      setIsLoading(true);
      await BookSyncService.updateBook(bookId, { title: editingTitle });

      setEditingBookId(null);
      setEditingTitle('');
      await loadBooks();

      toast.success(t('bookManagement.renameSuccess'));
    } catch (error) {
      logger.error('Failed to rename book', { context: 'BookManagementDialog', error: String(error) });
      toast.error(t('bookManagement.renameError'));
    } finally {
      setIsLoading(false);
    }
  };

  // Delete book with preview dialog
  const handleDeleteBook = async (bookId: string, title: string) => {
    if (!isOnline) {
      toast.warning(tPwa('pwa.offline.toast.mutationBlocked'));
      return;
    }
    setDeletingBookId(bookId);
    try {
      await showDeletePreview(
        {
          entityType: 'book',
          entityId: bookId,
          entityTitle: title,
        },
        async (confirmed, cascadeOptions) => {
          if (confirmed) {
            try {
              setIsLoading(true);
              await BookSyncService.deleteBook(bookId, cascadeOptions);
              await loadBooks();
              toast.success(t('bookManagement.deleteSuccess'));
            } catch (error) {
              logger.error('Failed to delete book', { context: 'BookManagementDialog', error: String(error) });
              toast.error(t('bookManagement.deleteError'));
            } finally {
              setIsLoading(false);
            }
          }
        }
      );
    } finally {
      setDeletingBookId(null);
    }
  };

  // Unified function to generate AI title suggestion
  const triggerAITitleGeneration = useCallback(async (bookId: string) => {
    try {
      // Get the full book data to create a prompt with complete context
      const fullBook = await BookSyncService.fetchBook(bookId);
      if (!fullBook) {
        throw new Error('Book not found');
      }

      // Call the AI hook with full book data
      await generateAITitle(bookId, fullBook.book_data);
    } catch (error) {
      logger.error('Failed to generate AI title', { context: 'BookManagementDialog', error: String(error) });
      toast.error(t('bookManagement.aiTitleError', 'Failed to generate AI title'));
      clearSuggestion();
    }
  }, [generateAITitle, clearSuggestion, t, toast]);

  // Apply AI suggestion to title input
  const applyAISuggestion = (suggestion: string) => {
    if (editingBookId) {
      setEditingTitle(suggestion);
      clearSuggestion();
    }
  };

  // Only close on backdrop click when mousedown AND mouseup both happened on
  // the backdrop itself — otherwise a text selection that drags out of an
  // input (mousedown inside modal → mouseup on backdrop) would close the dialog.
  const mouseDownOnBackdropRef = useRef(false);
  const handleBackdropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    mouseDownOnBackdropRef.current = e.target === e.currentTarget;
  };
  const handleBackdropMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && mouseDownOnBackdropRef.current) {
      onClose();
    }
    mouseDownOnBackdropRef.current = false;
  };

  if (!shouldRender) return null;

  // SSR safety check
  if (typeof document === 'undefined') {
    return null;
  }

  // Inner content shared between the mobile sheet and the desktop modal.
  // Uses a flex layout — header/search/bottom CTA are shrink-0,
  // the list is flex-1 with overflow-y-auto. Works in both shells
  // because each outer container sets display:flex; flex-direction:column.
  const innerContent = (
    <>
      {/* Header */}
      <div className="relative shrink-0 px-5 pt-4 flex items-start justify-between">
          <h2
            className="font-serif font-medium text-text-primary"
            style={{ fontSize: 26, lineHeight: 1.05, letterSpacing: '-0.015em' }}
          >
            {t('bookManagement.title')}{' '}
            <span className="font-serif italic text-text-secondary" style={{ fontSize: 16 }}>
              — {filteredAndSortedBooks.length}
            </span>
          </h2>
          <button
            onClick={onClose}
            aria-label={t('common.close', 'Schließen')}
            className="p-1.5 text-text-secondary -mr-1.5 -mt-0.5"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
              <path d="M5 5L15 15M15 5L5 15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* Search */}
        <div className="relative shrink-0 mt-3.5 mx-5">
          <div
            className="relative flex items-center bg-surface rounded-[2px]"
            style={{
              padding: '11px 14px 11px 40px',
              border: '1.4px solid var(--color-violet-ink)',
              boxShadow: 'inset 0 1px 2px rgba(0,0,0,.05)',
            }}
          >
            <span
              aria-hidden="true"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 rounded-full"
              style={{ width: 16, height: 16, border: '1.6px solid var(--color-violet-ink)' }}
            >
              <span
                className="absolute"
                style={{ right: -4, bottom: -4, width: 6, height: 1.6, background: 'var(--color-violet-ink)', transform: 'rotate(45deg)' }}
              />
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('atelier.search.placeholder')}
              className="flex-1 bg-transparent text-text-primary font-serif italic outline-none placeholder:text-text-muted"
              style={{ fontSize: 14 }}
            />
          </div>
        </div>

        {/* Books list — flex-1 wrapper, scrollable inner, fade overlay */}
        <div className="relative flex-1 min-h-0 mt-3 mx-5">
        <div
          ref={listRef}
          className="absolute inset-0 overflow-y-auto"
        >
          {isLoading && books.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-8 text-text-muted">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="font-serif italic">{t('bookManagement.loading')}</span>
            </div>
          ) : filteredAndSortedBooks.length === 0 ? (
            <div className="text-center py-8 font-serif italic text-text-muted">
              {books.length === 0
                ? t('bookManagement.noBooks')
                : t('bookManagement.noBooksForFilter', { defaultValue: 'Keine Treffer.' })}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {filteredAndSortedBooks.map((book) => {
                const isExpanded = expandedBookId === book.id;
                const isEditing = editingBookId === book.id;
                const isActive = book.is_active === true;
                const coverBook: CoverBook = { id: book.id, title: book.title };

                return (
                  <div
                    key={book.id}
                    className={cn(
                      'p-3 rounded-[2px] transition-shadow bg-surface',
                      isActive ? 'shadow-[0_4px_8px_-3px_rgba(60,40,20,.25)]' : 'shadow-[0_2px_4px_-2px_rgba(60,40,20,.18)]',
                    )}
                    style={{
                      border: '1px solid var(--color-border-subtle)',
                      borderLeft: isActive ? '4px solid var(--color-violet-ink)' : '1px solid var(--color-border-subtle)',
                      paddingLeft: isActive ? 14 : 18,
                    }}
                  >
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          className="w-full px-3 py-2 border-[1.4px] rounded-[2px] bg-surface text-text-primary font-serif outline-none"
                          style={{ borderColor: 'var(--color-violet-ink)', fontSize: 15 }}
                          autoFocus
                          disabled={isLoading || isGeneratingTitle}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameBook(book.id);
                            if (e.key === 'Escape') {
                              setEditingBookId(null);
                              setEditingTitle('');
                              clearSuggestion();
                            }
                          }}
                        />
                        <Button
                          variant="primary"
                          size="md"
                          onClick={() => triggerAITitleGeneration(book.id)}
                          disabled={isLoading || isGeneratingTitle}
                          isLoading={isGeneratingTitle}
                          fullWidth
                        >
                          {!isGeneratingTitle && <Bot className="w-4 h-4" />}
                          <span>
                            {isGeneratingTitle
                              ? t('bookManagement.generating', 'Generating...')
                              : t('bookManagement.aiRename', 'AI Rename')}
                          </span>
                        </Button>
                        <AISuggestionDisplay
                          aiSuggestion={aiSuggestion}
                          isGeneratingTitle={isGeneratingTitle}
                          applyAISuggestion={applyAISuggestion}
                          clearSuggestion={clearSuggestion}
                        />
                        <div className="flex gap-2">
                          <Button
                            variant="secondary"
                            size="md"
                            onClick={() => {
                              setEditingBookId(null);
                              setEditingTitle('');
                              clearSuggestion();
                            }}
                            disabled={isLoading || isGeneratingTitle}
                            className="flex-1"
                          >
                            {t('bookManagement.cancel')}
                          </Button>
                          <Button
                            variant="cta"
                            size="md"
                            onClick={() => handleRenameBook(book.id)}
                            disabled={!isOnline || isLoading || isGeneratingTitle || !editingTitle.trim()}
                            title={!isOnline ? tPwa('pwa.offline.disabled.mutation') : undefined}
                            className="flex-1"
                          >
                            {t('bookManagement.save')}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="w-full flex items-start gap-3 text-left"
                          onClick={() => setExpandedBookId(isExpanded ? null : book.id)}
                        >
                          <div
                            className="relative flex-shrink-0"
                            style={{ width: 36, aspectRatio: '3 / 4', filter: 'drop-shadow(0 3px 5px rgba(60,40,20,.18))' }}
                          >
                            <BookCover book={coverBook} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-baseline justify-between gap-1.5">
                              <div
                                className={cn(
                                  'font-sans font-bold uppercase whitespace-nowrap overflow-hidden text-ellipsis min-w-0',
                                  isActive ? 'text-violet-ink' : 'text-text-secondary',
                                )}
                                style={{ fontSize: 8, letterSpacing: '0.24em' }}
                              >
                                {book.book_type
                                  ? t(`bookManagement.bookTypes.${book.book_type}`).toUpperCase()
                                  : ''}
                                {book.book_type === 'childrens_book' && book.target_age_group
                                  ? ` · ${book.target_age_group} J.`
                                  : ''}
                              </div>
                              {isActive && (
                                <div
                                  className="font-sans font-bold uppercase text-violet-ink flex-shrink-0"
                                  style={{ fontSize: 8, letterSpacing: '0.22em' }}
                                >
                                  {t('atelier.list.activeLabel')}
                                </div>
                              )}
                            </div>
                            <div
                              className="font-serif font-medium text-text-primary overflow-hidden flex items-center gap-1.5"
                              style={{ fontSize: 15, lineHeight: 1.15, marginTop: 2 }}
                            >
                              <span className="overflow-hidden text-ellipsis whitespace-nowrap min-w-0">
                                {book.title || t('bookManagement.untitled')}
                              </span>
                              <OfflineBookStatusIcon bookId={book.id} size="sm" className="shrink-0" />
                            </div>
                            <div
                              className="font-serif italic text-text-secondary whitespace-nowrap overflow-hidden text-ellipsis"
                              style={{ fontSize: 11.5, marginTop: 4 }}
                            >
                              {t('bookManagement.sectionCount', { count: book.section_count, defaultValue: '{{count}} Abschnitte' })}{' '}
                              <span className="text-text-muted">·</span>{' '}
                              {book.total_word_count.toLocaleString(i18n.language || 'de-DE')} {t('atelier.hero.wordsLabel')}
                            </div>
                          </div>
                        </button>

                        {isExpanded && (
                          <div
                            className="mt-3 pt-3"
                            style={{ borderTop: '1px solid var(--color-border-subtle)' }}
                          >
                            {/* Credits row */}
                            <div
                              className="font-serif italic text-text-muted mb-2.5"
                              style={{ fontSize: 12 }}
                            >
                              {loadingCredits
                                ? t('bookManagement.creditsLoading', 'Credits werden geladen…')
                                : creditsError
                                  ? <span className="text-burgundy">{t('bookManagement.creditsError', 'Credits nicht verfügbar')}</span>
                                  : t('bookManagement.creditsUsed', {
                                      count: creditsMap[book.id] || 0,
                                      defaultValue: 'Credits: {{count}}',
                                    })}
                            </div>
                            {/* Action row */}
                            <div className="flex items-center justify-between">
                              {!(hideCtaButtonForActiveBook && isActive) && (
                                <BookCtaInkLink
                                  bookId={book.id}
                                  isOnline={isOnline}
                                  ctaButtonText={ctaButtonText || t('atelier.actions.open')}
                                  notDownloadedTooltip={tPwa('pwa.offline.disabled.bookNotDownloaded')}
                                  onClick={() => handleCtaClick(book.id)}
                                  onBlocked={() => toast.warning(tPwa('pwa.offline.disabled.bookNotDownloaded'))}
                                />
                              )}
                              <InkLink
                                size="sm"
                                className={!isOnline ? 'opacity-50 cursor-not-allowed' : undefined}
                                onClick={() => {
                                  if (!isOnline) {
                                    toast.warning(tPwa('pwa.offline.toast.mutationBlocked'));
                                    return;
                                  }
                                  setEditingBookId(book.id);
                                  setEditingTitle(book.title);
                                  setExpandedBookId(null);
                                }}
                              >
                                {t('atelier.actions.rename')}
                              </InkLink>
                              <InkLink
                                size="sm"
                                variant="danger"
                                className={!isOnline ? 'opacity-50 cursor-not-allowed' : undefined}
                                onClick={() => handleDeleteBook(book.id, book.title)}
                              >
                                {deletingBookId === book.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  t('atelier.actions.delete')
                                )}
                              </InkLink>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {/* Fade bottom — sibling of listRef, sticks to visible bottom edge */}
        <div
          aria-hidden="true"
          className="absolute left-0 right-0 bottom-0 pointer-events-none"
          style={{
            height: 50,
            background: 'linear-gradient(180deg, transparent, var(--color-background) 75%)',
          }}
        />
        </div>

        {/* Bottom — "Neues Buch" (new book) CTA card OR create form */}
        <div className="shrink-0 mx-5 mt-3 mb-7">
          {showCreateForm ? (
            <div
              className="p-3 bg-surface rounded-[2px] space-y-2"
              style={{
                border: '1.4px solid var(--color-violet-ink)',
                borderLeft: '4px solid var(--color-violet-ink)',
                boxShadow: '0 6px 14px -6px rgba(60,40,20,.3)',
              }}
            >
              <input
                type="text"
                value={newBookTitle}
                onChange={(e) => setNewBookTitle(e.target.value)}
                placeholder={t('bookManagement.createTitlePlaceholder')}
                className="w-full px-3 py-2 border rounded-[2px] bg-surface text-text-primary font-serif outline-none"
                style={{ borderColor: 'var(--color-border-subtle)', fontSize: 15 }}
                autoFocus
                disabled={isLoading}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateBook();
                  if (e.key === 'Escape') {
                    setShowCreateForm(false);
                    setNewBookTitle('');
                  }
                }}
              />
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    setShowCreateForm(false);
                    setNewBookTitle('');
                  }}
                  disabled={isLoading}
                  className="flex-1"
                >
                  {t('bookManagement.cancel')}
                </Button>
                <Button
                  variant="cta"
                  size="md"
                  onClick={handleCreateBook}
                  disabled={!isOnline || isLoading || !newBookTitle.trim()}
                  isLoading={isLoading}
                  title={!isOnline ? tPwa('pwa.offline.disabled.mutation') : undefined}
                  className="flex-1"
                >
                  {isLoading ? t('bookManagement.creating') : t('bookManagement.createButton')}
                </Button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => {
                if (!isOnline) {
                  toast.warning(tPwa('pwa.offline.toast.mutationBlocked'));
                  return;
                }
                setShowCreateForm(true);
              }}
              disabled={isLoading}
              title={!isOnline ? tPwa('pwa.offline.disabled.mutation') : undefined}
              className={cn(
                'w-full flex items-center gap-3.5 bg-surface rounded-[2px] text-left cursor-pointer',
                !isOnline && 'opacity-50 cursor-not-allowed',
              )}
              style={{
                padding: '14px 16px',
                border: '1.4px solid var(--color-violet-ink)',
                borderLeft: '4px solid var(--color-violet-ink)',
                boxShadow: '0 6px 14px -6px rgba(60,40,20,.3)',
              }}
            >
              {/* Dashed book stub */}
              <div
                className="relative flex-shrink-0 flex items-center justify-center font-serif italic font-medium text-violet-ink"
                style={{
                  width: 36,
                  aspectRatio: '3 / 4',
                  background:
                    'repeating-linear-gradient(135deg, transparent 0 6px, rgba(76,29,149,.10) 6px 7px)',
                  border: '1px dashed var(--color-violet-ink)',
                  fontSize: 22,
                  lineHeight: 1,
                }}
              >
                +
              </div>
              <div className="flex-1 min-w-0">
                <div
                  className="font-serif font-medium text-text-primary"
                  style={{ fontSize: 16, lineHeight: 1.1 }}
                >
                  {t('atelier.newBook.title')}
                </div>
                <div
                  className="font-serif italic text-text-secondary"
                  style={{ fontSize: 11, marginTop: 4 }}
                >
                  {t('atelier.newBook.subtitle')}
                </div>
              </div>
              <span
                className="font-serif italic text-violet-ink"
                style={{ fontSize: 20 }}
                aria-hidden="true"
              >
                ›
              </span>
            </button>
          )}
        </div>
    </>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-50 transition-[background-color,backdrop-filter] duration-[280ms] ease-out"
      onMouseDown={handleBackdropMouseDown}
      onMouseUp={handleBackdropMouseUp}
      style={{
        background: isOpen ? 'rgba(26,24,21,.6)' : 'rgba(26,24,21,0)',
        backdropFilter: isOpen ? 'blur(4px)' : 'blur(0px)',
        ...(isDesktop
          ? { display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }
          : {}),
      }}
    >
      {isDesktop ? (
        // Desktop: centered modal with fade + zoom-in animation.
        // Fixed height instead of max-height — otherwise the flex-1 list collapses
        // (the modal would shrink to content height and leave the list no room).
        <div
          className="relative w-full flex flex-col overflow-hidden"
          style={{
            maxWidth: 560,
            height: '85vh',
            maxHeight: 720,
            background: 'var(--color-background)',
            borderRadius: 14,
            boxShadow: '0 22px 40px -10px rgba(0,0,0,.55)',
            transform: isOpen ? 'scale(1)' : 'scale(0.96)',
            opacity: isOpen ? 1 : 0,
            transition: 'transform 220ms ease-out, opacity 220ms ease-out',
            willChange: 'transform, opacity',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {innerContent}
        </div>
      ) : (
        // Mobile: bottom sheet with slide-up and swipe-to-dismiss.
        // top: 36 reserves room for the drag affordance above the sheet.
        <div
          ref={sheetRef}
          className="absolute left-0 right-0 bottom-0 flex flex-col overflow-hidden transition-transform duration-[280ms] ease-out"
          style={{
            top: 36,
            background: 'var(--color-background)',
            borderRadius: '14px 14px 0 0',
            boxShadow: '0 -22px 40px -10px rgba(0,0,0,.55)',
            transform: dragOffsetY !== null
              ? `translateY(${dragOffsetY}px)`
              : isOpen ? 'translateY(0)' : 'translateY(100%)',
            transition: isDragging ? 'none' : undefined,
            willChange: 'transform',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Speckle texture — mobile only */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 25% 15%, rgba(110,33,16,.05), transparent 40%), radial-gradient(circle at 85% 85%, rgba(110,33,16,.04), transparent 40%)',
            }}
          />
          {/* Drag handle — mobile only */}
          <div
            aria-hidden="true"
            className="absolute top-2 left-1/2 -translate-x-1/2 pointer-events-none rounded-full"
            style={{ width: 42, height: 4, background: 'rgba(110,80,50,.35)' }}
          />
          {innerContent}
        </div>
      )}
    </div>,
    document.body
  );
};

export default BookManagementDialog;
