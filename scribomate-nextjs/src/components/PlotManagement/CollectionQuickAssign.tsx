'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderPlus, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { CollectionWithItemCount } from '@/types/collection.types';

interface CollectionQuickAssignProps {
  bookId: string;
  collections: CollectionWithItemCount[];
  bookCollectionIds: string[];
  onToggle: (collectionId: string, bookId: string) => void;
}

export const CollectionQuickAssign: React.FC<CollectionQuickAssignProps> = ({
  bookId,
  collections,
  bookCollectionIds,
  onToggle,
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen]);

  if (collections.length === 0) return null;

  return (
    <div className="relative" ref={popoverRef}>
      <RichTooltip content={t('plotManagement.assignToCollection', 'Assign to collection')} size="compact">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className={cn(
            'p-1.5 rounded-lg transition-colors',
            bookCollectionIds.length > 0
              ? 'text-cyan-500 hover:bg-cyan-500/15'
              : 'text-text-muted hover:bg-highlight-hover hover:text-text-secondary'
          )}
        >
          <FolderPlus className="w-4 h-4" />
        </button>
      </RichTooltip>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1 z-50 bg-panel border border-border rounded-lg shadow-xl py-1 min-w-[180px]">
          <div className="px-3 py-1.5 text-xs font-medium text-text-muted uppercase tracking-wider border-b border-border">
            {t('plotManagement.collections', 'Collections')}
          </div>
          {collections.map((collection) => {
            const isInCollection = bookCollectionIds.includes(collection.id);
            return (
              <button
                key={collection.id}
                onClick={() => onToggle(collection.id, bookId)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-highlight-hover transition-colors flex items-center gap-2"
              >
                <span className={cn(
                  'w-4 h-4 rounded border flex items-center justify-center flex-shrink-0',
                  isInCollection
                    ? 'bg-cyan-500 border-cyan-500 text-white'
                    : 'border-border'
                )}>
                  {isInCollection && <Check className="w-3 h-3" />}
                </span>
                <span className="truncate">{collection.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
