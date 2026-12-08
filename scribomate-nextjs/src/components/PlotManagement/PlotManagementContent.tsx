'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { PlusCircle, Loader2, ClipboardList, X, Search } from 'lucide-react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { BookSyncService, type BookSummary } from '@/lib/services/bookSync.service';
import type { BookStatus } from '@/lib/api/schemas/books.schema';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useDeletePreview } from '@/lib/contexts/DeletePreviewContext';
import { useActivateAndNavigate } from '@/lib/hooks/useActivateAndNavigate';
import { useToast } from '@/lib/hooks/useToast';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { cn } from '@/lib/utils';
import { getBookNavigationPath } from '@/lib/utils/bookNavigation';
import { Button } from '@/components/design-system';
import { logger } from '@/lib/logging';
import { PlotCard } from './PlotCard';
import { PlotFormDialog } from './PlotFormDialog';
import { WorkflowChoiceDialog } from './WorkflowChoiceDialog';
import { CollectionFilterBar } from './CollectionFilterBar';
import { CollectionFormDialog } from './CollectionFormDialog';
import { useCollections } from '@/lib/hooks/useCollections';

type StatusTab = BookStatus | 'all';

const STATUS_TABS: StatusTab[] = ['all', 'idea', 'in_progress', 'completed', 'published'];

export const PlotManagementContent: React.FC = () => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { isAuthenticated } = useAuth();
  const { activateBook, activateAndNavigate } = useActivateAndNavigate();
  const { isAdmin } = useUserRole();
  const { showDeletePreview } = useDeletePreview();

  const [books, setBooks] = useState<BookSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<StatusTab>('all');
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [editBookId, setEditBookId] = useState<string | null>(null);
  const [workflowBookId, setWorkflowBookId] = useState<string | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedRatings, setSelectedRatings] = useState<number[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCollectionDialog, setShowCollectionDialog] = useState(false);
  const [editCollectionId, setEditCollectionId] = useState<string | null>(null);

  // Collections
  const {
    collections,
    selectedCollectionId,
    setSelectedCollectionId,
    bookCollectionMap,
    createCollection,
    updateCollection,
    deleteCollection,
    toggleBookCollection,
    loadCollections,
  } = useCollections();

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Status-filtered books (used for tag count computation)
  const statusFilteredBooks = useMemo(() => {
    if (activeTab === 'all') return books;
    return books.filter((b) => b.status === activeTab);
  }, [books, activeTab]);

  // Filtered books (status + tags + collection + rating + search)
  const filteredBooks = useMemo(() => {
    let result = statusFilteredBooks;
    if (selectedTags.length > 0) {
      result = result.filter((b) =>
        selectedTags.every((tag) => b.tags?.includes(tag))
      );
    }
    if (selectedCollectionId) {
      result = result.filter((b) => {
        const ids = bookCollectionMap[b.id];
        return ids && ids.includes(selectedCollectionId);
      });
    }
    if (selectedRatings.length > 0) {
      result = result.filter((b) =>
        b.story_intelligence !== null && selectedRatings.includes(b.story_intelligence.overallRating)
      );
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter((b) => b.title.toLowerCase().includes(q));
    }
    return result;
  }, [statusFilteredBooks, selectedTags, selectedCollectionId, bookCollectionMap, selectedRatings, searchQuery]);

  // Available tags with counts (dynamic: reflect AND-filtered results for unselected tags)
  const availableTagsWithCounts = useMemo(() => {
    // Base: books that already match all currently selected tags
    const baseBooks = selectedTags.length > 0
      ? statusFilteredBooks.filter((b) =>
          selectedTags.every((tag) => b.tags?.includes(tag))
        )
      : statusFilteredBooks;

    const counts: Record<string, number> = {};
    for (const book of baseBooks) {
      for (const tag of book.tags || []) {
        counts[tag] = (counts[tag] || 0) + 1;
      }
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count }));
  }, [statusFilteredBooks, selectedTags]);

  // Available ratings with counts (only for books matching current status + tag + collection filter)
  const availableRatingsWithCounts = useMemo(() => {
    const base = statusFilteredBooks.filter((b) => {
      if (selectedTags.length > 0 && !selectedTags.every((tag) => b.tags?.includes(tag))) return false;
      if (selectedCollectionId) {
        const ids = bookCollectionMap[b.id];
        if (!ids || !ids.includes(selectedCollectionId)) return false;
      }
      return b.story_intelligence !== null;
    });
    const counts: Record<number, number> = {};
    for (const book of base) {
      const r = book.story_intelligence!.overallRating;
      counts[r] = (counts[r] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([rating, count]) => ({ rating: Number(rating), count }))
      .sort((a, b) => b.rating - a.rating);
  }, [statusFilteredBooks, selectedTags, selectedCollectionId, bookCollectionMap]);

  // All unique tags across all books (for autocomplete in dialog)
  const allUniqueTags = useMemo(() => {
    const tagSet = new Set<string>();
    for (const book of books) {
      for (const tag of book.tags || []) {
        tagSet.add(tag);
      }
    }
    return [...tagSet].sort();
  }, [books]);

  // Tab counts
  const tabCounts = useMemo(() => ({
    all: books.length,
    idea: books.filter((b) => b.status === 'idea').length,
    in_progress: books.filter((b) => b.status === 'in_progress').length,
    completed: books.filter((b) => b.status === 'completed').length,
    published: books.filter((b) => b.status === 'published').length,
  }), [books]);

  // Book being edited (for dialog pre-fill)
  const editBook = useMemo(() => {
    if (!editBookId) return undefined;
    return books.find((b) => b.id === editBookId);
  }, [books, editBookId]);

  // Load books
  const loadBooks = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsLoading(true);
      const fetched = await BookSyncService.fetchBooks();
      setBooks(fetched);
    } catch (error) {
      logger.error('Failed to load books', { context: 'PlotManagement', error: String(error) });
      toast.error(t('plotManagement.loadError', 'Failed to load books'));
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  useEffect(() => {
    loadBooks();
  }, [loadBooks]);

  // Status change handler
  const handleStatusChange = useCallback(async (bookId: string, newStatus: BookStatus) => {
    try {
      await BookSyncService.updateBookStatus(bookId, newStatus);
      setBooks((prev) =>
        prev.map((b) => (b.id === bookId ? { ...b, status: newStatus } : b))
      );
      toast.success(t('plotManagement.statusUpdated', 'Status updated'));
    } catch (error) {
      logger.error('Failed to update status', { context: 'PlotManagement', error: String(error) });
      toast.error(t('plotManagement.statusError', 'Failed to update status'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  // Start writing handler.
  //
  // The choice dialog offers the Book Creator and the Whiteboard. The Book
  // Creator is admin-only, so for everyone else the dialog would be a question
  // with a single possible answer — skip it and go straight to the whiteboard.
  const handleStartWriting = useCallback(async (bookId: string) => {
    if (isAdmin) {
      setWorkflowBookId(bookId);
      return;
    }

    try {
      await BookSyncService.updateBookStatus(bookId, 'in_progress');
      await activateAndNavigate(bookId, undefined, '/whiteboard');
    } catch (error) {
      logger.error('Failed to start writing', { context: 'PlotManagement', error: String(error) });
      toast.error(t('plotManagement.workflow.error', 'Failed to start'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, activateAndNavigate]);

  // Open book (navigate to correct workflow based on book state)
  const handleOpenBook = useCallback(async (bookId: string) => {
    try {
      setIsLoading(true);
      const book = books.find((b) => b.id === bookId);
      await activateBook(bookId);
      window.location.href = getBookNavigationPath(book);
    } catch (error) {
      logger.error('Failed to open book', { context: 'PlotManagement', error: String(error) });
      toast.error(t('plotManagement.openError', 'Failed to open book'));
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, activateBook]);

  // Delete handler
  const handleDelete = useCallback((bookId: string, title: string) => {
    showDeletePreview(
      { entityType: 'book', entityId: bookId, entityTitle: title },
      async (confirmed, cascadeOptions) => {
        if (confirmed) {
          try {
            await BookSyncService.deleteBook(bookId, cascadeOptions);
            setBooks((prev) => prev.filter((b) => b.id !== bookId));
            toast.success(t('plotManagement.deleteSuccess', 'Deleted'));
          } catch (error) {
            logger.error('Failed to delete book', { context: 'PlotManagement', error: String(error) });
            toast.error(t('plotManagement.deleteError', 'Failed to delete'));
          }
        }
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  // Edit handler
  const handleEdit = useCallback((bookId: string) => {
    setEditBookId(bookId);
  }, []);

  // Tag filter toggle
  const toggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }, []);

  // Rating filter toggle
  const toggleRating = useCallback((rating: number) => {
    setSelectedRatings((prev) =>
      prev.includes(rating) ? prev.filter((r) => r !== rating) : [...prev, rating]
    );
  }, []);

  // Shared reorder logic: move a book to a new index in the current list
  const moveBookToPosition = useCallback(async (bookId: string, newIndex: number) => {
    const currentList = activeTab === 'all' ? books : books.filter(b => b.status === activeTab);
    const oldIndex = currentList.findIndex((b) => b.id === bookId);
    if (oldIndex === -1 || newIndex < 0 || newIndex >= currentList.length || oldIndex === newIndex) return;

    const reordered = [...currentList];
    const [moved] = reordered.splice(oldIndex, 1);
    reordered.splice(newIndex, 0, moved);

    const allUpdates = reordered.map((b, i) => ({ id: b.id, sort_order: i }));
    const changedUpdates = allUpdates.filter((u, i) => reordered[i].sort_order !== u.sort_order);

    setBooks((prev) => {
      const updated = [...prev];
      for (const u of allUpdates) {
        const idx = updated.findIndex((b) => b.id === u.id);
        if (idx !== -1) updated[idx] = { ...updated[idx], sort_order: u.sort_order };
      }
      return updated.sort((a, b) => a.sort_order - b.sort_order);
    });

    if (changedUpdates.length === 0) return;
    try {
      await BookSyncService.reorderBooks(changedUpdates);
    } catch (error) {
      logger.error('Failed to reorder', { context: 'PlotManagement', error: String(error) });
      toast.error(t('plotManagement.reorderError', 'Failed to save order'));
      await loadBooks();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, activeTab, loadBooks, t]);

  // DnD handler — delegates to shared reorder logic
  const handleDragEnd = useCallback(async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const currentList = activeTab === 'all' ? books : books.filter(b => b.status === activeTab);
    const newIndex = currentList.findIndex((b) => b.id === over.id);
    if (newIndex === -1) return;

    await moveBookToPosition(active.id as string, newIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, activeTab, moveBookToPosition]);

  // Dialog saved callback (for both create and edit)
  const handleDialogSaved = useCallback(async () => {
    setShowCreateDialog(false);
    setEditBookId(null);
    await loadBooks();
  }, [loadBooks]);

  // Tab label helper
  const getTabLabel = (tab: StatusTab): string => {
    switch (tab) {
      case 'all': return t('plotManagement.tabs.all', 'All');
      case 'idea': return t('plotManagement.tabs.ideas', 'Ideas');
      case 'in_progress': return t('plotManagement.tabs.inProgress', 'In Progress');
      case 'completed': return t('plotManagement.tabs.completed', 'Completed');
      case 'published': return t('plotManagement.tabs.published', 'Published');
    }
  };

  const getTabColor = (tab: StatusTab, isActive: boolean): string => {
    if (!isActive) return 'text-text-muted hover:text-text-secondary';
    switch (tab) {
      case 'all': return 'bg-violet-500/20 text-violet-600 dark:text-violet-400';
      case 'idea': return 'bg-amber-500/20 text-amber-600 dark:text-amber-400';
      case 'in_progress': return 'bg-blue-500/20 text-blue-600 dark:text-blue-400';
      case 'completed': return 'bg-green-500/20 text-green-600 dark:text-green-400';
      case 'published': return 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400';
    }
  };

  return (
    <div className="container mx-auto px-6 py-12 max-w-4xl relative z-10">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-4xl md:text-5xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent tracking-tight flex items-center gap-3">
              <ClipboardList className="w-10 h-10 text-violet-500" />
              {t('plotManagement.title', 'Plot Management')}
            </h1>
            <div className="h-[2px] w-20 bg-gradient-to-r from-violet-600 to-cyan-500 rounded-full mt-3 mb-3" />
            <p className="text-lg text-text-secondary font-light">
              {t('plotManagement.subtitle', 'Plan, prioritize, and track your book ideas')}
            </p>
          </div>
          <Button
            variant="cta"
            size="lg"
            onClick={() => setShowCreateDialog(true)}
            disabled={isLoading}
            className="rounded-xl"
          >
            <PlusCircle className="w-5 h-5" />
            <span>{t('plotManagement.createPlot', 'New Idea')}</span>
          </Button>
        </div>
      </div>

      {/* Search Filter */}
      {books.length > 0 && (
        <div className="relative mb-6">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={i18n.language === 'de' ? 'Nach Titel suchen…' : 'Search by title…'}
            className="w-full pl-9 pr-9 py-2.5 text-sm rounded-xl bg-highlight/50 border border-border text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-violet-500/40"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Tab Filter */}
      <div className="flex rounded-xl bg-highlight/50 p-1 mb-6">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'flex-1 py-2.5 px-3 rounded-lg text-xs font-bold uppercase tracking-widest transition-all whitespace-nowrap',
              getTabColor(tab, activeTab === tab)
            )}
          >
            {getTabLabel(tab)}
            <span className="ml-1.5 opacity-70">({tabCounts[tab]})</span>
          </button>
        ))}
      </div>

      {/* Tag Filter Bar */}
      {availableTagsWithCounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <span className="text-xs font-medium text-text-muted uppercase tracking-wider mr-1">
            {t('plotManagement.filterByTags', 'Tags')}:
          </span>
          {availableTagsWithCounts.map(({ tag, count }) => (
            <button
              key={tag}
              onClick={() => toggleTag(tag)}
              className={cn(
                'px-2.5 py-1 text-xs font-medium rounded-full border transition-all',
                selectedTags.includes(tag)
                  ? 'bg-violet-500/25 text-violet-600 dark:text-violet-400 border-violet-500/40'
                  : 'bg-violet-500/10 text-text-secondary border-violet-500/20 hover:bg-violet-500/20'
              )}
            >
              #{tag}
              <span className="ml-1 opacity-60">{count}</span>
            </button>
          ))}
          {selectedTags.length > 0 && (
            <button
              onClick={() => setSelectedTags([])}
              className="px-2 py-1 text-xs text-text-muted hover:text-text-secondary transition-colors flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              {t('plotManagement.clearTagFilter', 'Clear')}
            </button>
          )}
        </div>
      )}

      {/* Collection Filter Bar */}
      <CollectionFilterBar
        collections={collections}
        selectedCollectionId={selectedCollectionId}
        onSelect={setSelectedCollectionId}
        onCreateNew={() => setShowCollectionDialog(true)}
        onEdit={(id) => setEditCollectionId(id)}
      />

      {/* Rating Filter Bar */}
      {availableRatingsWithCounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <span className="text-xs font-medium text-text-muted uppercase tracking-wider mr-1">
            {t('plotManagement.filterByRating', 'Rating')}:
          </span>
          {availableRatingsWithCounts.map(({ rating, count }) => (
            <button
              key={rating}
              onClick={() => toggleRating(rating)}
              className={cn(
                'px-2.5 py-1 text-xs font-medium rounded-full border transition-all',
                selectedRatings.includes(rating)
                  ? 'bg-amber-500/25 text-amber-600 dark:text-amber-400 border-amber-500/40'
                  : 'bg-amber-500/10 text-text-secondary border-amber-500/20 hover:bg-amber-500/20'
              )}
            >
              ★ {rating}
              <span className="ml-1 opacity-60">{count}</span>
            </button>
          ))}
          {selectedRatings.length > 0 && (
            <button
              onClick={() => setSelectedRatings([])}
              className="px-2 py-1 text-xs text-text-muted hover:text-text-secondary transition-colors flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              {t('plotManagement.clearRatingFilter', 'Clear')}
            </button>
          )}
        </div>
      )}

      {/* Book List */}
      {isLoading && books.length === 0 ? (
        <div className="text-center py-16 text-text-muted flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          {t('plotManagement.loading', 'Loading...')}
        </div>
      ) : filteredBooks.length === 0 ? (
        <div className="text-center py-16">
          <ClipboardList className="w-12 h-12 text-text-muted mx-auto mb-4 opacity-40" />
          <p className="text-text-muted text-lg">
            {searchQuery.trim()
              ? t('plotManagement.emptySearchFiltered', 'No books match "{{query}}"', { query: searchQuery.trim() })
              : selectedCollectionId
                ? t('plotManagement.emptyCollectionFiltered', 'No books in this collection')
                : selectedTags.length > 0
                  ? t('plotManagement.emptyTagFiltered', 'No books match the selected tags')
                  : activeTab === 'all'
                    ? t('plotManagement.emptyAll', 'No books yet. Create your first idea!')
                    : t('plotManagement.emptyFiltered', 'No books in this category')}
          </p>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={filteredBooks.map((b) => b.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-3">
              {filteredBooks.map((book) => (
                <PlotCard
                  key={book.id}
                  book={book}
                  onStatusChange={handleStatusChange}
                  onStartWriting={handleStartWriting}
                  onOpen={handleOpenBook}
                  onDelete={handleDelete}
                  onEdit={handleEdit}
                  isDragEnabled={true}
                  collections={collections}
                  bookCollectionIds={bookCollectionMap[book.id] || []}
                  onCollectionToggle={toggleBookCollection}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Create Dialog */}
      {showCreateDialog && (
        <PlotFormDialog
          mode="create"
          allTags={allUniqueTags}
          onClose={() => setShowCreateDialog(false)}
          onSaved={handleDialogSaved}
        />
      )}

      {/* Edit Dialog */}
      {editBookId && editBook && (
        <PlotFormDialog
          mode="edit"
          book={editBook}
          allTags={allUniqueTags}
          totalBooks={filteredBooks.length}
          currentPosition={filteredBooks.findIndex((b) => b.id === editBookId) + 1}
          onPositionChange={(newIndex) => moveBookToPosition(editBookId, newIndex)}
          onClose={() => setEditBookId(null)}
          onSaved={handleDialogSaved}
        />
      )}

      {workflowBookId && (
        <WorkflowChoiceDialog
          bookId={workflowBookId}
          onClose={() => setWorkflowBookId(null)}
        />
      )}

      {/* Create Collection Dialog */}
      {showCollectionDialog && (
        <CollectionFormDialog
          mode="create"
          onClose={() => setShowCollectionDialog(false)}
          onSaved={() => {
            setShowCollectionDialog(false);
            loadCollections();
          }}
          onCreate={createCollection}
        />
      )}

      {/* Edit Collection Dialog */}
      {editCollectionId && (
        <CollectionFormDialog
          mode="edit"
          collection={collections.find((c) => c.id === editCollectionId)}
          onClose={() => setEditCollectionId(null)}
          onSaved={() => {
            setEditCollectionId(null);
            loadCollections();
          }}
          onUpdate={updateCollection}
          onDelete={deleteCollection}
        />
      )}
    </div>
  );
};
