'use client';

// src/components/layout/UnifiedSidepanel/renderers/EntityPanelRenderer.tsx
import React, { useState, useMemo, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Trash2, GripVertical, LucideIcon } from 'lucide-react';
import { EntityPanelConfig, EntityTypeConfig } from '../types';
import { cn } from '@/lib/utils';
import { getIconComponent } from '@/lib/utils/iconHelpers';

interface EntityPanelRendererProps {
  config: EntityPanelConfig;
  data: Record<string, any>;
  onUpdate?: (key: string, value: any) => void;
}

interface EntitySectionProps {
  entityConfig: EntityTypeConfig;
  items: any[];
  isMultiSelect: boolean;
  isCurrentStep: boolean;
  defaultExpanded: boolean;
  onJumpToStep?: (step: string) => void;
  onRemove?: (item: any) => void;
}

const EntitySection = memo<EntitySectionProps>(({
  entityConfig,
  items,
  isMultiSelect,
  isCurrentStep,
  defaultExpanded,
  onJumpToStep,
  onRemove,
}) => {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const IconComponent = getIconComponent(entityConfig.icon);

  const hasItems = isMultiSelect ? items.length > 0 : !!items;
  const itemCount = isMultiSelect ? items.length : (items ? 1 : 0);

  return (
    <div className={cn(
      'border-b border-border last:border-b-0',
      isCurrentStep && 'bg-purple-50 dark:bg-purple-900/20'
    )}>
      {/* Section Header */}
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-highlight-hover transition-colors"
      >
        {isExpanded ? (
          <ChevronDown className="w-4 h-4 text-text-muted" />
        ) : (
          <ChevronRight className="w-4 h-4 text-text-muted" />
        )}
        <IconComponent className={cn(
          'w-5 h-5',
          isCurrentStep ? 'text-purple-500' : 'text-text-muted'
        )} />
        <span className={cn(
          'flex-1 text-left font-medium',
          isCurrentStep
            ? 'text-purple-600 dark:text-purple-400'
            : 'text-text-secondary'
        )}>
          {t(entityConfig.titleKey, entityConfig.type)}
        </span>
        {hasItems && (
          <span className="px-2 py-0.5 text-xs rounded-full bg-highlight text-text-secondary">
            {itemCount}
          </span>
        )}
        {onJumpToStep && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onJumpToStep(entityConfig.key);
            }}
            className="text-xs text-purple-500 hover:text-purple-700 dark:hover:text-purple-300"
          >
            {t('common.edit', 'Edit')}
          </button>
        )}
      </button>

      {/* Section Content */}
      {isExpanded && (
        <div className="px-4 pb-3">
          {!hasItems ? (
            <p className="text-sm text-text-muted italic py-2">
              {t('sidepanel.noItems', 'No items yet')}
            </p>
          ) : isMultiSelect ? (
            <div className="space-y-2">
              {items.map((item, index) => (
                <EntityItem
                  key={item.id || index}
                  item={item}
                  entityConfig={entityConfig}
                  onRemove={onRemove}
                />
              ))}
            </div>
          ) : (
            <EntityItem
              item={items}
              entityConfig={entityConfig}
              onRemove={onRemove}
            />
          )}
        </div>
      )}
    </div>
  );
});

EntitySection.displayName = 'EntitySection';

interface EntityItemProps {
  item: any;
  entityConfig: EntityTypeConfig;
  onRemove?: (item: any) => void;
}

const EntityItem = memo<EntityItemProps>(({ item, entityConfig, onRemove }) => {
  const preview = entityConfig.renderPreview?.(item);
  const displayValue = preview || item?.name || item?.title || JSON.stringify(item).slice(0, 50);

  return (
    <div className="flex items-center gap-2 p-2 rounded-lg bg-highlight border border-border">
      <GripVertical className="w-4 h-4 text-text-muted cursor-grab" />
      <span className="flex-1 text-sm text-text-secondary truncate">
        {displayValue}
      </span>
      {onRemove && (
        <button
          type="button"
          onClick={() => onRemove(item)}
          className="p-1 text-text-muted hover:text-red-500 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
});

EntityItem.displayName = 'EntityItem';

export const EntityPanelRenderer: React.FC<EntityPanelRendererProps> = ({
  config,
  data,
  onUpdate,
}) => {
  const orderedEntities = useMemo(() => {
    return config.order
      .map(key => config.entities.find(e => e.key === key))
      .filter((e): e is EntityTypeConfig => !!e);
  }, [config.entities, config.order]);

  return (
    <div className="flex flex-col">
      {orderedEntities.map((entityConfig) => {
        const items = data[entityConfig.key];
        const isMultiSelect = config.multiSelectEntities.includes(entityConfig.key);
        const isCurrentStep = config.currentStep === entityConfig.key;

        return (
          <EntitySection
            key={entityConfig.key}
            entityConfig={entityConfig}
            items={items}
            isMultiSelect={isMultiSelect}
            isCurrentStep={isCurrentStep}
            defaultExpanded={config.defaultExpanded ?? false}
            onJumpToStep={config.onJumpToStep}
            onRemove={config.onRemoveEntity ? (item) => config.onRemoveEntity!(entityConfig.type, item) : undefined}
          />
        );
      })}

      {config.footer && (
        <div className="p-4 border-t border-border">
          {config.footer}
        </div>
      )}
    </div>
  );
};

export default EntityPanelRenderer;
