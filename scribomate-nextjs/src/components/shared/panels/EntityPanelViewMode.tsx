// src/components/shared/panels/EntityPanelViewMode.tsx
'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { FieldRenderer } from './FieldRenderers';
import { getPanelConfig, getCardConfig } from '@/lib/config/entities';
import type { EntityFieldConfig, CompressionData, Translatable } from '@/lib/config/entities/types';

/* ========== Helper: useT hook ========== */

function useT() {
  const { t } = useTranslation();
  return (value: Translatable | undefined): string => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    return t(value.i18nKey, value.default || value.i18nKey);
  };
}

/* ========== Props Interface ========== */

interface Props {
  entityType: string;
  item: any | null;
  entityFields: EntityFieldConfig[];
  isCurrentStep: boolean;
  onReorderItems?: (items: any[]) => void;
  items?: any[];
  onUpdateField?: (fieldKey: string, newValue: any) => void;
  showCompressed?: boolean;
  compressionData?: CompressionData | null;
}

/* ========== Component ========== */

const EntityPanelViewMode: React.FC<Props> = ({
  entityType,
  item,
  entityFields,
  isCurrentStep,
  onReorderItems,
  items = [],
  onUpdateField,
  showCompressed = false,
  compressionData = null
}) => {
  const tHelper = useT();
  const { t: rawT } = useTranslation();
  const panelCfg = getPanelConfig(entityType);
  const cardCfg = getCardConfig(entityType);

  // Sortable state
  const isSortable = panelCfg.sortable && items.length > 1 && onReorderItems;
  const [movingItemId, setMovingItemId] = React.useState<string | null>(null);

  /* ========== Early-Out: No item selected ========== */
  if (!item) {
    const panelTitle = tHelper(panelCfg.title);
    const emptyMsg = isCurrentStep
      ? rawT('common.notSelectedYet', { entity: panelTitle, defaultValue: `No ${panelTitle.toLowerCase()} selected yet` })
      : rawT('common.unlockedAfterPreviousStep', { defaultValue: 'Complete previous step to unlock' });

    return (
      <p className="text-sm text-text-muted italic">
        {emptyMsg}
      </p>
    );
  }

  /* ========== Compressed View ========== */
  if (showCompressed && compressionData) {
    return (
      <div className="p-4 bg-green-50 dark:bg-green-900/20 border-2 border-green-500/50 rounded-lg shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-lg">📦</span>
          <span className="text-sm font-bold text-green-700 dark:text-green-300">
            Compressed ({compressionData.level.toUpperCase()})
          </span>
          {compressionData.metrics && (
            <span className="text-xs font-semibold text-text-secondary bg-highlight px-2 py-1 rounded">
              -{compressionData.metrics.reductionPercentage}%
            </span>
          )}
        </div>
        <div className="text-sm text-text-primary leading-relaxed whitespace-pre-wrap">
          {compressionData.compressed || '(No compressed text available)'}
        </div>
      </div>
    );
  }

  /* ========== Panel Fields ========== */
  const panelFields = entityFields
    .filter((f) => f.panel?.visible)
    .sort((a, b) => (a.panel?.order || 0) - (b.panel?.order || 0));

  /* ========== Sorting Handlers ========== */
  const getItemId = (i: any) => cardCfg.getIdentifier(i);
  const currentIndex = items.findIndex((i) => getItemId(i) === getItemId(item));

  const handleMoveUp = () => {
    if (currentIndex <= 0 || !onReorderItems) return;
    const id = getItemId(item);
    setMovingItemId(id);

    const newItems = [...items];
    [newItems[currentIndex - 1], newItems[currentIndex]] = [newItems[currentIndex], newItems[currentIndex - 1]];
    onReorderItems(newItems);

    setTimeout(() => setMovingItemId(null), 300);
  };

  const handleMoveDown = () => {
    if (currentIndex >= items.length - 1 || currentIndex < 0 || !onReorderItems) return;
    const id = getItemId(item);
    setMovingItemId(id);

    const newItems = [...items];
    [newItems[currentIndex], newItems[currentIndex + 1]] = [newItems[currentIndex + 1], newItems[currentIndex]];
    onReorderItems(newItems);

    setTimeout(() => setMovingItemId(null), 300);
  };

  const canMoveUp = currentIndex > 0;
  const canMoveDown = currentIndex >= 0 && currentIndex < items.length - 1;

  /* ========== Sortable Rendering ========== */
  if (isSortable) {
    const id = getItemId(item);

    return (
      <div>
        <div
          className={`
            flex gap-2 p-2 rounded-lg border border-border
            bg-surface/30
            ${movingItemId === id ? 'opacity-60 border-dashed border-purple-500' : ''}
          `}
        >
          {/* Content */}
          <div className="flex-1">
            {panelFields.map((f) => (
              <FieldRenderer key={f.key} field={f} item={item} onUpdateField={onUpdateField} />
            ))}
          </div>

          {/* Sort Controls */}
          <div className="flex flex-col items-center justify-center gap-1 px-2">
            <span className="text-xs text-text-secondary mb-1">
              {currentIndex + 1}/{items.length}
            </span>

            <button
              type="button"
              disabled={!canMoveUp}
              onClick={handleMoveUp}
              className={`
                w-8 h-8 rounded-full border flex items-center justify-center transition-colors
                ${canMoveUp
                  ? 'bg-highlight hover:bg-highlight-hover border-border'
                  : 'bg-highlight border-border opacity-50 cursor-not-allowed'
                }
              `}
            >
              <ChevronUp className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={!canMoveDown}
              onClick={handleMoveDown}
              className={`
                w-8 h-8 rounded-full border flex items-center justify-center transition-colors
                ${canMoveDown
                  ? 'bg-highlight hover:bg-highlight-hover border-border'
                  : 'bg-highlight border-border opacity-50 cursor-not-allowed'
                }
              `}
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        {panelCfg.customPanelFooter?.(item)}
      </div>
    );
  }

  /* ========== Default Rendering ========== */
  return (
    <div className="bg-transparent">
      {panelFields.map((f) => (
        <FieldRenderer key={f.key} field={f} item={item} onUpdateField={onUpdateField} />
      ))}
      {panelCfg.customPanelFooter?.(item)}
    </div>
  );
};

export default EntityPanelViewMode;
