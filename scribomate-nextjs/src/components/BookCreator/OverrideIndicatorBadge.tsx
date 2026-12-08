// src/components/BookCreator/OverrideIndicatorBadge.tsx
'use client';

/**
 * OverrideIndicatorBadge Component
 *
 * Visual indicator showing when a wizard step has been pre-filled with a prompt override
 * from the Whiteboard. Displays a badge to provide transparency to the user.
 *
 * Features:
 * - Gradient background matching app design system
 * - Icon + text layout
 * - Dark mode support
 * - Accessible with aria-label
 *
 * @see usePromptOverrides hook for data flow
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Lightbulb, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface OverrideIndicatorBadgeProps {
  /** Optional CSS classes for styling customization */
  className?: string;
  /** Optional test ID for testing */
  testId?: string;
  /** Badge variant - determines styling */
  variant?: 'default' | 'compact' | 'gradient';
  /** Show icon */
  showIcon?: boolean;
}

/**
 * OverrideIndicatorBadge Component
 *
 * Displays a badge indicating that the current step's content came from Whiteboard extraction.
 *
 * Usage:
 * ```tsx
 * {hasOverride && <OverrideIndicatorBadge />}
 * ```
 */
export function OverrideIndicatorBadge({
  className = '',
  testId = 'override-indicator-badge',
  variant = 'gradient',
  showIcon = true,
}: OverrideIndicatorBadgeProps) {
  const { t } = useTranslation();

  const variantClasses = {
    default: 'bg-violet-500/10 text-violet-500 border border-violet-500/20',
    compact: 'bg-violet-500/20 text-violet-500',
    gradient: 'bg-gradient-to-r from-purple-500 to-cyan-500 text-white shadow-sm',
  };

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold',
        variantClasses[variant],
        className
      )}
      data-testid={testId}
      role="status"
      aria-label={t('bookCreator.fromWhiteboard', 'From Whiteboard')}
    >
      {showIcon && (
        variant === 'gradient' ? (
          <Sparkles className="w-3 h-3" />
        ) : (
          <Lightbulb className="w-3 h-3" />
        )
      )}
      <span>{t('bookCreator.fromWhiteboard', 'From Whiteboard')}</span>
    </div>
  );
}

export default OverrideIndicatorBadge;
