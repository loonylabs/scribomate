'use client';

/**
 * LoreConflictsPanel
 *
 * Expandable panel component that displays detailed lore conflicts
 * detected during validation.
 *
 * Shows each conflict with:
 * - Severity indicator (warning/error)
 * - Description of the conflict
 * - Optional suggestion for resolution
 * - Related lore ID for traceability
 *
 * @since WorldLore Feature - Enhanced World Building
 */

import React from 'react';
import { AlertTriangle, XCircle, Lightbulb, Link } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LoreConflict, LoreValidationResult } from '@/types/world-lore.types';

export interface LoreConflictsPanelProps {
  /** Validation result containing conflicts */
  validationResult: LoreValidationResult;
  /** Whether the panel is expanded */
  isExpanded: boolean;
  /** Callback to toggle expansion */
  onToggle?: () => void;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Single conflict item component
 */
function ConflictItem({ conflict }: { conflict: LoreConflict }) {
  const { t } = useTranslation();

  const severityConfig = {
    warning: {
      icon: AlertTriangle,
      bgColor: 'bg-warning/10',
      borderColor: 'border-warning/20',
      iconColor: 'text-warning',
      label: t('loreValidation.severity.warning', 'Warning'),
    },
    error: {
      icon: XCircle,
      bgColor: 'bg-danger/10',
      borderColor: 'border-danger/20',
      iconColor: 'text-danger',
      label: t('loreValidation.severity.error', 'Error'),
    },
  };

  const config = severityConfig[conflict.severity];
  const Icon = config.icon;

  const typeLabels: Record<string, string> = {
    rule_violation: t('loreValidation.type.ruleViolation', 'Rule Violation'),
    fact_contradiction: t('loreValidation.type.factContradiction', 'Fact Contradiction'),
    naming_inconsistency: t('loreValidation.type.namingInconsistency', 'Naming Inconsistency'),
  };

  return (
    <div
      className={`p-3 rounded-lg border ${config.bgColor} ${config.borderColor}`}
    >
      {/* Header */}
      <div className="flex items-center gap-2 mb-2">
        <Icon className={`w-4 h-4 ${config.iconColor}`} />
        <span className="text-xs font-medium text-text-secondary">
          {typeLabels[conflict.type] || conflict.type}
        </span>
      </div>

      {/* Description */}
      <p className="text-sm text-text-primary mb-2">
        {conflict.description}
      </p>

      {/* Suggestion (if available) */}
      {conflict.suggestion && (
        <div className="flex items-start gap-2 mt-2 p-2 bg-highlight rounded">
          <Lightbulb className="w-4 h-4 text-mint-500 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-text-secondary">
            {conflict.suggestion}
          </p>
        </div>
      )}

      {/* Related Lore ID (if available) */}
      {conflict.relatedLoreId && (
        <div className="flex items-center gap-1.5 mt-2 text-xs text-text-muted">
          <Link className="w-3 h-3" />
          <span>{conflict.relatedLoreId}</span>
        </div>
      )}
    </div>
  );
}

/**
 * LoreConflictsPanel component
 */
export function LoreConflictsPanel({
  validationResult,
  isExpanded,
  onToggle,
  className = '',
}: LoreConflictsPanelProps) {
  const { t } = useTranslation();
  const { conflicts, consistencyScore } = validationResult;

  if (!isExpanded || conflicts.length === 0) {
    return null;
  }

  const errorCount = conflicts.filter((c) => c.severity === 'error').length;
  const warningCount = conflicts.filter((c) => c.severity === 'warning').length;

  return (
    <div className={`mt-3 p-4 bg-panel rounded-lg border border-border ${className}`}>
      {/* Summary Header */}
      <div className="flex items-center justify-between mb-4">
        <h4 className="text-sm font-medium text-text-primary">
          {t('loreValidation.conflictsTitle', 'Lore Conflicts')}
        </h4>
        <div className="flex items-center gap-3 text-xs text-text-secondary">
          <span>
            {t('loreValidation.score', 'Score: {{score}}%', { score: consistencyScore })}
          </span>
          {errorCount > 0 && (
            <span className="text-danger">
              {t('loreValidation.errorCount', '{{count}} error', { count: errorCount })}
            </span>
          )}
          {warningCount > 0 && (
            <span className="text-warning">
              {t('loreValidation.warningCount', '{{count}} warning', { count: warningCount })}
            </span>
          )}
        </div>
      </div>

      {/* Conflicts List */}
      <div className="space-y-3">
        {conflicts.map((conflict, index) => (
          <ConflictItem key={`${conflict.type}-${index}`} conflict={conflict} />
        ))}
      </div>
    </div>
  );
}

export default LoreConflictsPanel;
