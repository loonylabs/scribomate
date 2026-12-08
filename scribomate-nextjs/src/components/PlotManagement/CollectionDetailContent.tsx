'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Loader2, FolderOpen, Trash2 } from 'lucide-react';
import { CollectionService } from '@/lib/services/collection.service';
import { useToast } from '@/lib/hooks/useToast';
import { cn } from '@/lib/utils';
import { Button } from '@/components/design-system';
import { logger } from '@/lib/logging';
import type { Collection, CollectionItemWithBook } from '@/types/collection.types';

export const CollectionDetailContent: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const params = useParams();
  const collectionId = params.collectionId as string;

  const [collection, setCollection] = useState<Collection | null>(null);
  const [items, setItems] = useState<CollectionItemWithBook[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadCollection = useCallback(async () => {
    try {
      setIsLoading(true);
      const result = await CollectionService.fetchCollection(collectionId);
      setCollection(result.collection);
      setItems(result.items);
    } catch (error) {
      logger.error('Failed to load collection', { context: 'CollectionDetail', error: String(error) });
      toast.error(t('plotManagement.collectionDetail.loadError', 'Failed to load collection'));
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionId]);

  useEffect(() => {
    loadCollection();
  }, [loadCollection]);

  const handleRemoveBook = useCallback(async (bookId: string) => {
    try {
      await CollectionService.removeBookFromCollection(collectionId, bookId);
      setItems((prev) => prev.filter((item) => item.bookId !== bookId));
      toast.success(t('plotManagement.collectionDetail.bookRemoved', 'Book removed'));
    } catch (error) {
      logger.error('Failed to remove book', { context: 'CollectionDetail', error: String(error) });
      toast.error(t('plotManagement.collectionDetail.removeError', 'Failed to remove book'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionId]);

  if (isLoading) {
    return (
      <div className="container mx-auto px-6 py-12 max-w-4xl relative z-10">
        <div className="text-center py-16 text-text-muted flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          {t('plotManagement.loading', 'Loading...')}
        </div>
      </div>
    );
  }

  if (!collection) {
    return (
      <div className="container mx-auto px-6 py-12 max-w-4xl relative z-10">
        <div className="text-center py-16">
          <p className="text-text-muted text-lg">
            {t('plotManagement.collectionDetail.notFound', 'Collection not found')}
          </p>
        </div>
      </div>
    );
  }

  const STATUS_COLORS: Record<string, string> = {
    idea: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25',
    in_progress: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/25',
    completed: 'bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/25',
  };

  return (
    <div className="container mx-auto px-6 py-12 max-w-4xl relative z-10">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <FolderOpen className="w-8 h-8 text-cyan-500" />
          <h1 className="text-3xl font-serif font-bold text-text-primary">
            {collection.title}
          </h1>
          <span className={cn(
            'px-2 py-0.5 text-xs font-medium rounded-full border',
            'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/25'
          )}>
            {collection.collectionType === 'sequential'
              ? t('plotManagement.collectionDetail.sequential', 'Sequential')
              : t('plotManagement.collectionDetail.thematic', 'Thematic')}
          </span>
        </div>
        {collection.description && (
          <p className="text-text-secondary text-lg ml-11">
            {collection.description}
          </p>
        )}
        <div className="h-[2px] w-20 bg-gradient-to-r from-cyan-600 to-violet-500 rounded-full mt-3 ml-11" />
      </div>

      {/* Book List */}
      {items.length === 0 ? (
        <div className="text-center py-16">
          <FolderOpen className="w-12 h-12 text-text-muted mx-auto mb-4 opacity-40" />
          <p className="text-text-muted text-lg">
            {t('plotManagement.collectionDetail.empty', 'No books in this collection yet')}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, index) => (
            <div
              key={item.id}
              className="p-4 rounded-xl border-2 border-border bg-panel flex items-center gap-4"
            >
              {collection.collectionType === 'sequential' && (
                <span className="text-lg font-bold text-text-muted w-8 text-center flex-shrink-0">
                  {index + 1}
                </span>
              )}
              <div className="flex-1 min-w-0">
                <h3 className="text-lg font-semibold text-text-primary truncate">
                  {item.bookTitle}
                </h3>
              </div>
              <span className={cn(
                'px-2.5 py-1 text-xs font-bold rounded-full border whitespace-nowrap',
                STATUS_COLORS[item.bookStatus] || STATUS_COLORS.idea
              )}>
                {t(`plotManagement.status.${item.bookStatus}`, item.bookStatus)}
              </span>
              <Button
                variant="danger"
                size="sm"
                onClick={() => handleRemoveBook(item.bookId)}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
