'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { PlusCircle, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { CollectionWithItemCount } from '@/types/collection.types';

interface CollectionFilterBarProps {
  collections: CollectionWithItemCount[];
  selectedCollectionId: string | null;
  onSelect: (collectionId: string | null) => void;
  onCreateNew: () => void;
  onEdit: (collectionId: string) => void;
}

export const CollectionFilterBar: React.FC<CollectionFilterBarProps> = ({
  collections,
  selectedCollectionId,
  onSelect,
  onCreateNew,
  onEdit,
}) => {
  const { t } = useTranslation();

  if (collections.length === 0) {
    return (
      <div className="flex items-center gap-2 mb-4">
        <span className="text-xs font-medium text-text-muted uppercase tracking-wider mr-1">
          {t('plotManagement.collections', 'Collections')}:
        </span>
        <button
          onClick={onCreateNew}
          className="px-2.5 py-1 text-xs font-medium rounded-full border border-dashed border-cyan-500/30 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 transition-all flex items-center gap-1"
        >
          <PlusCircle className="w-3 h-3" />
          {t('plotManagement.newCollection', 'New')}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 mb-4">
      <span className="text-xs font-medium text-text-muted uppercase tracking-wider mr-1">
        {t('plotManagement.collections', 'Collections')}:
      </span>

      {/* All pill */}
      <button
        onClick={() => onSelect(null)}
        className={cn(
          'px-2.5 py-1 text-xs font-medium rounded-full border transition-all',
          selectedCollectionId === null
            ? 'bg-cyan-500/25 text-cyan-600 dark:text-cyan-400 border-cyan-500/40'
            : 'bg-cyan-500/10 text-text-secondary border-cyan-500/20 hover:bg-cyan-500/20'
        )}
      >
        {t('plotManagement.allCollections', 'All')}
      </button>

      {/* Collection pills */}
      {collections.map((collection) => (
        <div key={collection.id} className="group relative flex items-center">
          <button
            onClick={() =>
              onSelect(selectedCollectionId === collection.id ? null : collection.id)
            }
            className={cn(
              'px-2.5 py-1 text-xs font-medium rounded-full border transition-all',
              selectedCollectionId === collection.id
                ? 'bg-cyan-500/25 text-cyan-600 dark:text-cyan-400 border-cyan-500/40'
                : 'bg-cyan-500/10 text-text-secondary border-cyan-500/20 hover:bg-cyan-500/20'
            )}
          >
            {collection.title}
            <span className="ml-1 opacity-60">{collection.itemCount}</span>
          </button>
          <RichTooltip content={t('plotManagement.editCollection', 'Edit collection')} size="compact">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onEdit(collection.id);
              }}
              className="hidden group-hover:flex ml-0.5 p-0.5 rounded text-text-muted hover:text-cyan-500 transition-colors"
            >
              <Pencil className="w-3 h-3" />
            </button>
          </RichTooltip>
        </div>
      ))}

      {/* New collection button */}
      <button
        onClick={onCreateNew}
        className="px-2.5 py-1 text-xs font-medium rounded-full border border-dashed border-cyan-500/30 text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 transition-all flex items-center gap-1"
      >
        <PlusCircle className="w-3 h-3" />
        {t('plotManagement.newCollection', 'New')}
      </button>
    </div>
  );
};
