'use client';

// src/components/SeriesManager/SeriesDnaCard.tsx
/**
 * Compact display card for a single series-level entity (genre, setting, etc.).
 * Shows entity name and key details. Click triggers edit confirmation dialog.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil } from 'lucide-react';
import { IconButton } from '@/components/design-system';
import { cn } from '@/lib/utils';

interface SeriesDnaCardProps {
  label: string;
  entityName?: string;
  description?: string;
  icon: React.ElementType;
  isEmpty: boolean;
  onEdit: () => void;
}

export const SeriesDnaCard: React.FC<SeriesDnaCardProps> = ({
  label,
  entityName,
  description,
  icon: Icon,
  isEmpty,
  onEdit,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'p-4 rounded-xl border-2 transition-all',
        isEmpty
          ? 'border-dashed border-border bg-panel/50'
          : 'border-border bg-panel hover:border-accent-violet/50'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="shrink-0 mt-0.5">
            <Icon className="w-5 h-5 text-accent-violet" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-text-muted uppercase tracking-wider mb-1">
              {label}
            </p>
            {isEmpty ? (
              <p className="text-sm text-text-muted italic">
                {t('seriesManager.dna.notSet', 'Not set yet')}
              </p>
            ) : (
              <>
                <p className="text-sm font-semibold text-text-primary truncate">
                  {entityName}
                </p>
                {description && (
                  <p className="text-xs text-text-secondary line-clamp-2 mt-0.5">
                    {description}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <IconButton
          size="sm"
          styleMode="outline"
          onClick={onEdit}
          tooltip={t('seriesManager.dna.edit', 'Edit')}
        >
          <Pencil className="w-3.5 h-3.5" />
        </IconButton>
      </div>
    </div>
  );
};
