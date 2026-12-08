'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCheck, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/design-system';

/**
 * Props for the AddAllActionBar component
 */
export interface AddAllActionBarProps {
  /** Total number of items available to add */
  totalItems: number;
  /** Number of items already added */
  addedCount: number;
  /** Whether adding is in progress */
  isLoading?: boolean;
  /** Callback to add all items */
  onAddAll: () => void;
  /** Callback to jump to next step */
  onContinue: () => void;
  /** Additional className */
  className?: string;
}

/**
 * AddAllActionBar - Action bar for multi-select wizard steps
 *
 * Provides "Add All" functionality with state transitions:
 * - No items added: "Add All" button enabled
 * - Some items added: "Add All" button disabled with tooltip
 * - All items added: "Continue" button to next step
 *
 * @example
 * ```tsx
 * <AddAllActionBar
 *   totalItems={characters.length}
 *   addedCount={addedCharacters.length}
 *   isLoading={isAddingAll}
 *   onAddAll={handleAddAllCharacters}
 *   onContinue={goToNextStep}
 * />
 * ```
 */
export function AddAllActionBar({
  totalItems,
  addedCount,
  isLoading = false,
  onAddAll,
  onContinue,
  className,
}: AddAllActionBarProps) {
  const { t } = useTranslation();

  // Don't render if no items
  if (totalItems === 0) {
    return null;
  }

  const allAdded = addedCount >= totalItems;
  const hasAnyAdded = addedCount > 0;
  const isDisabled = hasAnyAdded && !allAdded;

  // All items added - show Continue button
  if (allAdded) {
    return (
      <div className={cn('flex justify-end', className)}>
        <Button variant="cta" size="md" onClick={onContinue} className="rounded-xl">
          {t('bookCreator.multiSelect.continue', 'Continue')}
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    );
  }

  // Show Add All button (enabled or disabled)
  return (
    <div className={cn('flex justify-end', className)}>
      <div className="relative group">
        <Button
          variant={isDisabled ? 'secondary' : 'cta'}
          size="md"
          onClick={onAddAll}
          disabled={isDisabled || isLoading}
          isLoading={isLoading}
          className="rounded-xl"
        >
          {!isLoading && <CheckCheck className="w-4 h-4" />}
          {isLoading
            ? t('bookCreator.multiSelect.adding', 'Adding...')
            : t('bookCreator.multiSelect.addAll', 'Add All')}
        </Button>

        {/* Tooltip for disabled state */}
        {isDisabled && !isLoading && (
          <div
            className={cn(
              'absolute right-0 bottom-full mb-2 px-3 py-2 rounded-lg',
              'bg-panel text-text-primary text-xs',
              'opacity-0 group-hover:opacity-100 transition-opacity',
              'whitespace-nowrap pointer-events-none z-10',
              'shadow-lg border border-border'
            )}
          >
            {t(
              'bookCreator.multiSelect.addAllDisabledTooltip',
              'Only available when no items have been added yet. Remove existing items to use this.'
            )}
            {/* Tooltip arrow */}
            <div
              className={cn(
                'absolute right-4 top-full w-0 h-0',
                'border-l-4 border-r-4 border-t-4',
                'border-l-transparent border-r-transparent',
                'border-t-border'
              )}
            />
          </div>
        )}
      </div>
    </div>
  );
}
