'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import {
  AGE_GROUP_OPTIONS,
  type TargetAgeGroup,
  type AgeGroupOption,
} from '@/shared/config/target-age-group.config';

interface AgeGroupSelectorProps {
  selected: TargetAgeGroup | null;
  onSelect: (group: TargetAgeGroup) => void;
  disabled?: boolean;
  /**
   * Visual variant.
   * - `classic` (default): two-line pills with publishing category subtitle, 2-row layout.
   * - `warm`: minimal Lora-italic pills in a horizontal row, "Alter:" prefix, violet-ink fill on select.
   *           Mirrors the Authors-Workspace mockup used on Whiteboard-Strategy-Selection.
   */
  variant?: 'classic' | 'warm';
}

export const AgeGroupSelector: React.FC<AgeGroupSelectorProps> = ({
  selected,
  onSelect,
  disabled = false,
  variant = 'classic',
}) => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === 'en';

  if (variant === 'warm') {
    return (
      <div className="flex flex-row items-center gap-1.5 justify-start flex-wrap">
        <span className="font-serif italic text-[11px] text-text-muted mr-1">
          {t('ageGroupSelector.shortLabel', isEn ? 'Age:' : 'Alter:')}
        </span>
        {AGE_GROUP_OPTIONS.map((option) => {
          const isSelected = selected === option.value;
          const isDisabledPill = option.disabled;
          const isClickable = !disabled && !isDisabledPill;
          const label = isEn ? option.labelEn : option.labelDe;
          const tooltip = isDisabledPill
            ? (isEn ? option.tooltipEn : option.tooltipDe)
            : undefined;

          return (
            <div key={option.value} className="relative group">
              <button
                type="button"
                onClick={() => isClickable && onSelect(option.value as TargetAgeGroup)}
                disabled={!isClickable}
                className={cn(
                  'flex-shrink-0 px-3 py-1 rounded-full border font-serif italic text-xs transition-colors',
                  isSelected
                    ? 'bg-violet-ink text-surface border-violet-ink'
                    : isDisabledPill
                      ? 'bg-transparent text-text-muted border-border opacity-40 cursor-not-allowed'
                      : 'bg-transparent text-text-secondary border-border hover:border-violet-ink/50',
                  disabled && !isDisabledPill && 'opacity-50 cursor-not-allowed'
                )}
              >
                {label}
              </button>
              {tooltip && (
                <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 px-3 py-1.5 bg-gray-900 text-white text-xs rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                  {tooltip}
                  <div className="absolute left-1/2 -translate-x-1/2 top-full w-0 h-0 border-x-4 border-x-transparent border-t-4 border-t-gray-900" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-row gap-2">
      {AGE_GROUP_OPTIONS.map((option) => {
        const isSelected = selected === option.value;
        const isDisabledPill = option.disabled;
        const isClickable = !disabled && !isDisabledPill;

        const label = isEn ? option.labelEn : option.labelDe;
        const subtitle = isEn ? option.publishingCategoryEn : option.publishingCategoryDe;
        const tooltip = isDisabledPill
          ? (isEn ? option.tooltipEn : option.tooltipDe)
          : undefined;

        return (
          <div key={option.value} className="relative group flex-1">
            <button
              type="button"
              onClick={() => isClickable && onSelect(option.value as TargetAgeGroup)}
              disabled={!isClickable}
              className={cn(
                'w-full py-3 px-2 rounded-lg border-2 flex flex-col items-center transition-colors',
                isSelected
                  ? 'border-violet-500 bg-violet-500/10'
                  : isDisabledPill
                    ? 'border-border bg-panel opacity-40 cursor-not-allowed'
                    : 'border-border bg-panel hover:border-violet-300 dark:hover:border-violet-700',
                disabled && !isDisabledPill && 'opacity-50 cursor-not-allowed'
              )}
            >
              <span
                className={cn(
                  'text-sm font-semibold',
                  isSelected
                    ? 'text-violet-600 dark:text-violet-400'
                    : 'text-text-primary'
                )}
              >
                {label}
              </span>
              <span
                className={cn(
                  'text-[10px] mt-0.5 text-center leading-tight',
                  isSelected
                    ? 'text-violet-500 dark:text-violet-400'
                    : 'text-text-muted'
                )}
              >
                {subtitle}
              </span>
            </button>
            {/* Tooltip for disabled pill */}
            {tooltip && (
              <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 px-3 py-1.5 bg-gray-900 text-white text-xs rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                {tooltip}
                <div className="absolute left-1/2 -translate-x-1/2 top-full w-0 h-0 border-x-4 border-x-transparent border-t-4 border-t-gray-900" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default AgeGroupSelector;
