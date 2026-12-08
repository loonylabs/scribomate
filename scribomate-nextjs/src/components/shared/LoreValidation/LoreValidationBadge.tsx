'use client';

/**
 * LoreValidationBadge
 *
 * Small badge component that displays the lore consistency score
 * and conflict count for a validated draft.
 *
 * Color coding:
 * - Green (score >= 90): "Lore Consistent"
 * - Amber (score 70-89): "X Issues"
 * - Red (score < 70): "Y Conflicts"
 *
 * @since WorldLore Feature - Enhanced World Building
 */

import React from 'react';
import { CheckCircle, AlertTriangle, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LoreValidationResult } from '@/types/world-lore.types';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { LORE_VALIDATION } from '@/types/world-lore.types';

export interface LoreValidationBadgeProps {
  /** Validation result from the validate-lore-consistency API */
  validationResult: LoreValidationResult;
  /** Click handler to expand conflicts panel */
  onClick?: () => void;
  /** Additional CSS classes */
  className?: string;
  /** Compact mode for tight spaces */
  compact?: boolean;
}

/**
 * Get status based on consistency score
 */
function getStatus(score: number): 'success' | 'warning' | 'error' {
  if (score >= LORE_VALIDATION.THRESHOLD_SUCCESS) return 'success';
  if (score >= LORE_VALIDATION.THRESHOLD_WARNING) return 'warning';
  return 'error';
}

/**
 * LoreValidationBadge component
 */
export function LoreValidationBadge({
  validationResult,
  onClick,
  className = '',
  compact = false,
}: LoreValidationBadgeProps) {
  const { t } = useTranslation();
  const { consistencyScore, conflicts } = validationResult;
  const status = getStatus(consistencyScore);

  const statusConfig = {
    success: {
      icon: CheckCircle,
      bgColor: 'bg-success/20',
      borderColor: 'border-success/30',
      textColor: 'text-success',
      label: t('loreValidation.consistent', 'Lore Consistent'),
    },
    warning: {
      icon: AlertTriangle,
      bgColor: 'bg-warning/20',
      borderColor: 'border-warning/30',
      textColor: 'text-warning',
      label: t('loreValidation.issues', '{{count}} Issue', { count: conflicts.length }),
    },
    error: {
      icon: XCircle,
      bgColor: 'bg-danger/20',
      borderColor: 'border-danger/30',
      textColor: 'text-danger',
      label: t('loreValidation.conflicts', '{{count}} Conflict', { count: conflicts.length }),
    },
  };

  const config = statusConfig[status];
  const Icon = config.icon;

  // Click handling for expandable conflicts panel
  const handleClick = onClick
    ? (e: React.MouseEvent) => {
        e.stopPropagation();
        onClick();
      }
    : undefined;

  const baseClasses = `inline-flex items-center gap-1.5 rounded-full text-xs font-medium border ${config.bgColor} ${config.borderColor} ${config.textColor}`;
  const sizeClasses = compact ? 'px-1.5 py-0.5' : 'px-2 py-1';
  const interactiveClasses = onClick ? 'cursor-pointer hover:opacity-80 transition-opacity' : '';

  return (
    <RichTooltip content={t('loreValidation.score', 'Consistency Score: {{score}}%', { score: consistencyScore })} size="compact">
      <span
        className={`${baseClasses} ${sizeClasses} ${interactiveClasses} ${className}`}
        onClick={handleClick}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
      >
        <Icon className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        {!compact && <span>{config.label}</span>}
        {compact && conflicts.length > 0 && <span>{conflicts.length}</span>}
      </span>
    </RichTooltip>
  );
}

export default LoreValidationBadge;
