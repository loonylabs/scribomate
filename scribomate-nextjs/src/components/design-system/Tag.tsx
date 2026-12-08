// src/components/design-system/Tag.tsx
'use client';

import React, { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export type TagVariant = 'primary' | 'secondary' | 'tertiary' | 'success' | 'warning' | 'danger';
export type TagSize = 'default' | 'compact';

interface TagProps {
  children: React.ReactNode;
  variant?: TagVariant;
  size?: TagSize;
  icon?: string;
  className?: string;
  onClick?: () => void;
  onRemove?: () => void;
}

const variantStyles: Record<TagVariant, string> = {
  primary: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
  secondary: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  // Tertiary: Use subtle purple tint for better contrast on gray card backgrounds
  tertiary: 'bg-highlight text-text-secondary',
  success: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  warning: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  danger: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
};

const sizeStyles: Record<TagSize, string> = {
  default: 'px-3 py-1.5 text-sm',
  compact: 'px-2 py-0.5 text-xs',
};

function TagComponent({
  children,
  variant = 'tertiary',
  size = 'default',
  icon,
  className,
  onClick,
  onRemove,
}: TagProps) {
  const { t } = useTranslation();
  const isClickable = onClick !== undefined;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full font-medium transition-colors',
        variantStyles[variant],
        sizeStyles[size],
        isClickable && 'cursor-pointer hover:opacity-80',
        className
      )}
      onClick={onClick}
      role={isClickable ? 'button' : undefined}
    >
      {icon && <span className="mr-0.5">{icon}</span>}
      {children}
      {onRemove && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="ml-1 hover:opacity-70"
          aria-label={t('common.aria.removeTag', 'Remove tag')}
        >
          &times;
        </button>
      )}
    </span>
  );
}

// Wrap with React.memo for performance optimization
export const Tag = memo(TagComponent);

export default Tag;
