'use client';

// src/components/layout/FloatingMenu/MenuBadge.tsx
/**
 * Badge component for FloatingMenu
 * - Shows status/info (e.g. "Saving", "Token: 80%")
 * - Supports different colors and pulse animation
 */

import React from 'react';
import { cn } from '@/lib/utils';

export interface MenuBadgeProps {
  text: string;
  color?: 'primary' | 'success' | 'warning' | 'error';
  pulse?: boolean;
  visible?: boolean;
}

const colorClasses = {
  primary: {
    bg: 'bg-purple-500/20',
    text: 'text-purple-600 dark:text-purple-400',
    pulse: 'bg-purple-500',
  },
  success: {
    bg: 'bg-green-500/20',
    text: 'text-green-600 dark:text-green-400',
    pulse: 'bg-green-500',
  },
  warning: {
    bg: 'bg-amber-500/20',
    text: 'text-amber-600 dark:text-amber-400',
    pulse: 'bg-amber-500',
  },
  error: {
    bg: 'bg-red-500/20',
    text: 'text-red-600 dark:text-red-400',
    pulse: 'bg-red-500',
  },
};

export const MenuBadge: React.FC<MenuBadgeProps> = ({
  text,
  color = 'primary',
  pulse = false,
  visible = true,
}) => {
  if (!visible) return null;

  const colors = colorClasses[color];

  return (
    <div className={cn(
      "px-3 py-1.5 rounded-xl flex flex-row items-center",
      colors.bg
    )}>
      {pulse && (
        <div className={cn(
          "w-2 h-2 rounded-full mr-1.5 animate-pulse",
          colors.pulse
        )} />
      )}
      <span className={cn("text-xs font-semibold", colors.text)}>
        {text}
      </span>
    </div>
  );
};

export default MenuBadge;
