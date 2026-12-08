'use client';

import React from 'react';
import { Smile, GraduationCap, BookOpen, LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { BookType } from '@/shared/config/book-types.config';

const BOOK_TYPE_OPTIONS: Array<{
  id: BookType;
  i18nKey: string;
  icon: LucideIcon;
}> = [
  { id: BookType.ChildrensBook, i18nKey: 'bookType.types.childrens_book', icon: Smile },
  { id: BookType.YoungAdult, i18nKey: 'bookType.types.young_adult', icon: GraduationCap },
  { id: BookType.Novel, i18nKey: 'bookType.types.novel', icon: BookOpen },
];

interface BookTypeSelectorProps {
  selected: BookType | null;
  onSelect: (type: BookType) => void;
  disabled?: boolean;
  /**
   * Visual variant.
   * - `classic` (default): icon + label, 3-col grid, border-2.
   * - `warm`: minimal Lora-italic pills in a horizontal row, violet-ink fill on select.
   *           Mirrors the Authors-Workspace mockup used on Mode-Type-Selection.
   */
  variant?: 'classic' | 'warm';
}

export const BookTypeSelector: React.FC<BookTypeSelectorProps> = ({
  selected,
  onSelect,
  disabled = false,
  variant = 'classic',
}) => {
  const { t } = useTranslation();

  if (variant === 'warm') {
    return (
      <div className="flex flex-row gap-1.5 justify-start flex-wrap">
        {BOOK_TYPE_OPTIONS.map((option) => {
          const isSelected = selected === option.id;
          const label = t(option.i18nKey, option.id);

          return (
            <button
              key={option.id}
              type="button"
              onClick={() => !disabled && onSelect(option.id)}
              disabled={disabled}
              className={cn(
                'flex-shrink-0 px-3 py-1 rounded-full border font-serif italic text-xs transition-colors',
                isSelected
                  ? 'bg-violet-ink text-surface border-violet-ink'
                  : 'bg-transparent text-text-secondary border-border hover:border-violet-ink/50',
                disabled && 'opacity-50 cursor-not-allowed'
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-3 gap-2">
      {BOOK_TYPE_OPTIONS.map((option) => {
        const isSelected = selected === option.id;
        const Icon = option.icon;
        const label = t(option.i18nKey, option.id);

        return (
          <button
            key={option.id}
            type="button"
            onClick={() => !disabled && onSelect(option.id)}
            disabled={disabled}
            className={cn(
              "py-3 px-2 rounded-lg border-2 flex flex-col items-center transition-colors w-full",
              isSelected
                ? "border-violet-500 bg-violet-500/10"
                : "border-border bg-panel hover:border-violet-300 dark:hover:border-violet-700",
              disabled && "opacity-50 cursor-not-allowed"
            )}
          >
            <Icon
              className={cn(
                "w-6 h-6",
                isSelected ? "text-violet-500" : "text-gray-400"
              )}
            />
            <span
              className={cn(
                "text-xs mt-1 text-center font-medium",
                isSelected
                  ? "text-violet-600 dark:text-violet-400"
                  : "text-text-secondary"
              )}
            >
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export default BookTypeSelector;
