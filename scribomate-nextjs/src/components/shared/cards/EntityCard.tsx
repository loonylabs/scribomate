// src/components/shared/cards/EntityCard.tsx
// Entity card component for displaying generated suggestions
// Uses card config from entity registry for consistent rendering

'use client';

import React, { ReactNode, useMemo, memo } from 'react';
import { cn } from '@/lib/utils';
import {
  Check,
  Circle,
  CheckCircle,
  CheckSquare,
  Square,
  Pin,
  PinOff,
  Plus,
  ArrowRight,
  FileText,
} from 'lucide-react';
import { getCardConfig, isEntityRegistered } from '@/lib/config/entities';
import { Button } from '@/components/design-system';

// Entity card props
export interface EntityCardProps<T = Record<string, unknown>> {
  /** The entity type (genre, character, etc.) */
  entityType: string;
  /** The entity item data */
  item: T;
  /** Whether this card is selected */
  isSelected: boolean;
  /** Callback when card is clicked/selected */
  onSelect: () => void;
  /** Optional callback for "select and continue" action */
  onSelectAndContinue?: () => void;
  /** Custom rendering functions */
  customRender?: {
    title?: (item: T) => string | ReactNode;
    description?: (item: T) => string | ReactNode;
    footer?: (item: T) => ReactNode;
  };
  /** Custom header content */
  renderHeader?: (item: T) => ReactNode;
  /** Selection mode: single or multiple */
  selectionMode?: 'single' | 'multiple';
  /** Always show the selection indicator */
  alwaysShowSelectionIndicator?: boolean;
  /** Allow adding to collection (multi-select) */
  allowAddToCollection?: boolean;
  /** Is this item added to collection */
  isAddedToCollection?: boolean;
  /** Callback to add to collection */
  onAddToCollection?: () => void;
  /** Is this item pinned */
  isPinned?: boolean;
  /** Callback to toggle pin */
  onTogglePin?: () => void;
  /** Callback to view content */
  onViewContent?: (fieldKey: string) => void;
  /** Custom selection indicator */
  selectionIndicator?: ReactNode;
  /** Loading state */
  isLoading?: boolean;
  /** Border radius style - defaults to rounded-xl */
  borderRadius?: 'rounded-sm' | 'rounded-md' | 'rounded-lg' | 'rounded-xl';
}

// Default field extractors for common entity types
// NOTE: Internal keys are always English (camelCase)
const DEFAULT_TITLE_FIELDS: Record<string, string> = {
  genre: 'name',
  setting: 'name',
  audience: 'name',
  plot: 'name',
  narrative: 'name',
  character: 'name',
  section: 'name',
};

const DEFAULT_DESCRIPTION_FIELDS: Record<string, string> = {
  genre: 'description',
  setting: 'description',
  audience: 'description',
  plot: 'description',
  narrative: 'description',
  character: 'description',
  section: 'description',
};

/**
 * EntityCard - Card for displaying entity suggestions
 * Updated with Whiteboard design tokens for consistency
 * Wrapped with React.memo for performance optimization
 */
function EntityCardComponent<T extends Record<string, unknown>>({
  entityType,
  item,
  isSelected,
  onSelect,
  onSelectAndContinue,
  customRender,
  renderHeader,
  selectionMode = 'single',
  alwaysShowSelectionIndicator = true,
  allowAddToCollection = false,
  isAddedToCollection = false,
  onAddToCollection,
  isPinned = false,
  onTogglePin,
  onViewContent,
  selectionIndicator,
  isLoading = false,
  borderRadius = 'rounded-xl',
}: EntityCardProps<T>) {
  // Get card configuration for this entity type (like old frontend)
  const cardConfig = useMemo(
    () => (isEntityRegistered(entityType) ? getCardConfig(entityType) : null),
    [entityType]
  );

  // Use custom rendering functions if provided, otherwise use config (like old frontend)
  const renderTitle = customRender?.title || cardConfig?.renderTitle;
  const renderDescription = customRender?.description || cardConfig?.renderDescription;
  const renderFooter = customRender?.footer || cardConfig?.renderFooter;

  // Memoize title extraction to prevent re-computation on every render
  const title = useMemo((): string => {
    if (renderTitle) {
      const result = renderTitle(item as any);
      return typeof result === 'string' ? result : '';
    }
    // Fallback to default fields
    const field = DEFAULT_TITLE_FIELDS[entityType];
    return field && item[field] ? String(item[field]) : 'Untitled';
  }, [renderTitle, item, entityType]);

  // Memoize description extraction to prevent re-computation on every render
  const description = useMemo((): string => {
    if (renderDescription) {
      const result = renderDescription(item as any);
      return typeof result === 'string' ? result : '';
    }
    // Fallback to default fields
    const field = DEFAULT_DESCRIPTION_FIELDS[entityType];
    return field && item[field] ? String(item[field]) : '';
  }, [renderDescription, item, entityType]);

  // Selection indicator based on mode (green checkmark when selected like old frontend)
  const renderSelectionIndicator = () => {
    if (selectionIndicator) return selectionIndicator;
    if (!isSelected && !alwaysShowSelectionIndicator) return null;

    if (selectionMode === 'multiple') {
      return isSelected ? (
        <CheckSquare className="w-5 h-5 text-green-500" />
      ) : (
        <Square className="w-5 h-5 text-text-muted" />
      );
    }

    // Single mode: filled green checkmark circle when selected
    return isSelected ? (
      <CheckCircle className="w-5 h-5 text-green-500" />
    ) : (
      <Circle className="w-5 h-5 text-text-muted" />
    );
  };

  // Add to collection button
  const renderAddToCollectionButton = () => {
    if (!allowAddToCollection) return null;

    if (isAddedToCollection) {
      return (
        <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-green-500/10 dark:bg-green-500/20">
          <Check className="w-4 h-4 text-green-500" />
          <span className="text-xs font-medium text-green-600 dark:text-green-400">
            Added
          </span>
        </div>
      );
    }

    return (
      <Button
        variant="cta"
        size="sm"
        onClick={(e) => {
          e.stopPropagation();
          onAddToCollection?.();
        }}
      >
        <Plus className="w-4 h-4" />
        Add
      </Button>
    );
  };

  // Pin button
  const renderPinButton = () => {
    if (!onTogglePin) return null;

    return (
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onTogglePin();
        }}
        className={cn(
          'absolute top-3 left-3 z-20 p-1.5 rounded-full border transition-all duration-200',
          isPinned
            ? 'bg-cta/20 border-cta/50'
            : 'bg-transparent border-border hover:bg-highlight dark:hover:bg-highlight'
        )}
      >
        {isPinned ? (
          <Pin className="w-4 h-4 text-cta" />
        ) : (
          <PinOff className="w-4 h-4 text-text-muted" />
        )}
      </button>
    );
  };

  // Content viewer button
  const renderContentViewerButton = () => {
    if (!onViewContent) return null;

    return (
      <button
        onClick={(e) => {
          e.stopPropagation();
          onViewContent('content');
        }}
        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-highlight border border-border hover:bg-highlight-hover transition-colors mr-2"
      >
        <FileText className="w-4 h-4 text-violet-500" />
        <span className="text-xs font-medium text-text-secondary">
          View
        </span>
      </button>
    );
  };

  // Footer content (uses renderFooter from config or customRender)
  const footerContent = renderFooter ? renderFooter(item as any) : null;
  const headerContent = renderHeader ? renderHeader(item) : null;

  return (
    <div
      onClick={onSelect}
      className={cn(
        'relative group cursor-pointer overflow-hidden',
        'p-5 border-2',
        borderRadius,
        'transition-all duration-300 shadow-sm',
        isSelected
          ? 'border-cta/50 bg-cta/10'
          : 'border-border bg-surface hover:border-cta/50 hover:shadow-md hover:bg-highlight',
        isLoading && 'opacity-50 pointer-events-none'
      )}
    >
      {/* Left accent bar - appears on hover */}
      <div
        className={cn(
          'absolute left-0 top-0 bottom-0 w-1 bg-cta',
          'opacity-0 group-hover:opacity-100 transition-opacity duration-300'
        )}
      />

      {/* Pin Button */}
      {renderPinButton()}

      {/* Content */}
      <div className={cn('relative z-10', onTogglePin && 'pl-8')}>
        {/* Header with title and actions */}
        <div className="flex items-start justify-between gap-3 mb-2">
          <h4 className="font-serif text-lg text-text-primary flex-1">
            {title}
          </h4>

          <div className="flex items-center gap-2">
            {/* Content viewer button */}
            {renderContentViewerButton()}

            {/* Add to collection button */}
            {allowAddToCollection && renderAddToCollectionButton()}

            {/* Selection indicator */}
            {renderSelectionIndicator()}

            {/* Next button - Navigation (Violet) */}
            {onSelectAndContinue && (
              <Button
                variant="nav"
                size="icon"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectAndContinue();
                }}
                className="rounded-full"
              >
                <ArrowRight className="w-5 h-5" />
              </Button>
            )}
          </div>
        </div>

        {/* Custom header */}
        {headerContent && (
          <div className="mb-2 text-sm text-text-secondary">
            {headerContent}
          </div>
        )}

        {/* Description */}
        {description && (
          <p className="text-sm text-text-secondary leading-relaxed font-light">
            {description}
          </p>
        )}

        {/* Footer */}
        {footerContent && (
          <div className="mt-3">
            {typeof footerContent === 'string' || typeof footerContent === 'number' ? (
              <span className="text-sm text-text-muted">
                {footerContent}
              </span>
            ) : (
              footerContent
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Wrap with React.memo for performance optimization
// Custom comparison for better control over re-renders
export const EntityCard = memo(EntityCardComponent) as typeof EntityCardComponent;

export default EntityCard;
