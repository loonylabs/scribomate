/**
 * JudyHelpMenu - Manual help mode content
 *
 * Shows contextual help options when user manually opens Judy
 * without an active tip.
 *
 * Restore-tip entry: when the user previously dismissed a tip on this page,
 * a "📍 Tipp für diese Seite" ("tip for this page") entry appears on top to
 * restore that tip.
 * The entry is session+pathname scoped — once consumed or the user
 * navigates away, it disappears.
 *
 * The generic actions (disable tips / contact support) live in the shared
 * JudyHelpActions component so the reactive Mira FAQ view can reuse them.
 */
'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw, MapPin } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { JudyHelpActions } from './JudyHelpActions';
import type { JudyFeature } from '@/lib/judy';

interface JudyHelpMenuProps {
  feature?: JudyFeature;
  onClose: () => void;
  /** Callback to restart the feature tour */
  onRestartTour?: () => void;
  /** Whether a tour is available for current feature */
  hasTour?: boolean;
  /** True when a previously dismissed tip is restorable */
  hasDismissedTip?: boolean;
  /** Restore the last dismissed tip */
  onShowDismissedTip?: () => void;
  /** Disable Judy tips permanently */
  onDisableTips?: () => void;
}

export function JudyHelpMenu({
  feature: _feature,
  onClose,
  onRestartTour,
  hasTour,
  hasDismissedTip = false,
  onShowDismissedTip,
  onDisableTips,
}: JudyHelpMenuProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <h3 className="text-lg font-semibold text-text-primary">
        {t('judy.help.title')}
      </h3>

      <div className="space-y-2">
        {/* "Tipp für diese Seite" (tip for this page) — only when a dismissed tip is available */}
        {hasDismissedTip && onShowDismissedTip && (
          <button
            onClick={onShowDismissedTip}
            className="w-full text-left p-3 rounded-lg bg-highlight hover:bg-highlight-hover border border-violet-400/50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-violet-500" />
              <span className="font-medium text-text-primary">
                {t('judy.help.tipForThisPage.title', 'Tipp für diese Seite')}
              </span>
            </div>
            <div className="text-sm text-text-muted mt-1">
              {t('judy.help.tipForThisPage.description', 'Den letzten Hinweis nochmal anzeigen')}
            </div>
          </button>
        )}

        {/* Restart Tour - only show if tour is available */}
        {hasTour && onRestartTour && (
          <button
            onClick={onRestartTour}
            className="w-full text-left p-3 rounded-lg bg-highlight hover:bg-highlight-hover border border-border transition-colors"
          >
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-violet-500" />
              <span className="font-medium text-text-primary">
                {t('judy.help.restartTour.title')}
              </span>
            </div>
            <div className="text-sm text-text-muted mt-1">
              {t('judy.help.restartTour.description')}
            </div>
          </button>
        )}

        {/* Generic actions (disable tips / contact support) */}
        <JudyHelpActions onDisableTips={onDisableTips} />
      </div>

      <div className="pt-2">
        <Button variant="secondary" size="sm" fullWidth onClick={onClose}>
          {t('judy.help.close')}
        </Button>
      </div>
    </div>
  );
}

export default JudyHelpMenu;
