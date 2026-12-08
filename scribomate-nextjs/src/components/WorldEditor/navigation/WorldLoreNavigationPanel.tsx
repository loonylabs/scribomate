'use client';

/**
 * WorldLoreNavigationPanel - Info panel for WorldLore in the navigation sidepanel
 *
 * Shows a summary of the WorldLore data (premise snippet, rules count, facts count).
 * This is a read-only info panel - WorldLore is created in the Book Creator.
 *
 * @since World Editor Restructure
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Globe, Sparkles, MapPin, ScrollText } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WorldLore } from '@/types/world-lore.types';

interface WorldLoreNavigationPanelProps {
  /** WorldLore data (null if not yet created) */
  worldLore: WorldLore | null;
  /** Whether the panel is loading */
  isLoading?: boolean;
  /** Whether the panel is expanded */
  isExpanded: boolean;
  /** Toggle panel expansion */
  onToggle: () => void;
}

export const WorldLoreNavigationPanel: React.FC<WorldLoreNavigationPanelProps> = ({
  worldLore,
  isLoading,
  isExpanded,
  onToggle,
}) => {
  const { t } = useTranslation();

  const hasLore = worldLore && (
    worldLore.premise ||
    worldLore.rules.length > 0 ||
    worldLore.places.length > 0 ||
    worldLore.facts.length > 0
  );

  const rulesCount = worldLore?.rules.length || 0;
  const placesCount = worldLore?.places.length || 0;
  const factsCount = worldLore?.facts.length || 0;

  // Truncate premise for preview
  const premisePreview = worldLore?.premise
    ? worldLore.premise.length > 80
      ? worldLore.premise.substring(0, 77) + '...'
      : worldLore.premise
    : null;

  return (
    <div className="group">
      {/* Panel Header */}
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-3 py-3 px-2 hover:bg-highlight rounded-xl transition-all duration-300 cursor-pointer"
      >
        <div className={cn(
          'w-8 h-8 rounded-full flex items-center justify-center shrink-0',
          hasLore
            ? 'bg-emerald-500/10 text-emerald-500'
            : 'bg-text-muted/10 text-text-muted'
        )}>
          <Globe className="w-4 h-4" />
        </div>

        <div className="flex-1 text-left min-w-0">
          <span className="font-serif text-sm font-bold text-text-primary tracking-tight">
            {t('worldEditor.worldLore', 'World Lore')}
          </span>
          {hasLore && (
            <span className="ml-2 text-xs text-text-muted">
              ({rulesCount + placesCount + factsCount})
            </span>
          )}
        </div>

        <ChevronDown
          className={cn(
            'w-4 h-4 text-text-muted transition-transform duration-300 shrink-0',
            isExpanded && 'rotate-180'
          )}
        />
      </button>

      {/* Panel Content (Expanded) */}
      {isExpanded && (
        <div className="mt-1 pl-4 ml-4 border-l border-border/40 space-y-3 pb-2">
          {isLoading ? (
            <div className="py-4 text-center">
              <div className="w-5 h-5 border-2 border-accent-violet/30 border-t-accent-violet rounded-full animate-spin mx-auto" />
              <p className="text-xs text-text-muted mt-2">
                {t('worldEditor.loadingLore', 'Loading lore...')}
              </p>
            </div>
          ) : hasLore ? (
            <>
              {/* Premise Preview */}
              {premisePreview && (
                <div className="flex items-start gap-2 py-2">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-text-secondary italic line-clamp-2">
                    &ldquo;{premisePreview}&rdquo;
                  </p>
                </div>
              )}

              {/* Stats Row */}
              <div className="flex flex-wrap gap-3 py-2">
                {rulesCount > 0 && (
                  <div className="flex items-center gap-1.5">
                    <ScrollText className="w-3.5 h-3.5 text-violet-500" />
                    <span className="text-xs text-text-secondary">
                      {rulesCount} {t('worldEditor.rules', 'Rules')}
                    </span>
                  </div>
                )}

                {placesCount > 0 && (
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-500" />
                    <span className="text-xs text-text-secondary">
                      {placesCount} {t('worldEditor.places', 'Places')}
                    </span>
                  </div>
                )}

                {factsCount > 0 && (
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span className="text-xs text-text-secondary">
                      {factsCount} {t('worldEditor.facts', 'Facts')}
                    </span>
                  </div>
                )}
              </div>

              {/* Info Text */}
              <p className="text-[10px] text-text-muted italic">
                {t('worldEditor.loreInfoText', 'View details in the main panel. Edit in Book Creator.')}
              </p>
            </>
          ) : (
            /* Empty State */
            <div className="py-4 text-center">
              <Globe className="w-8 h-8 text-text-muted/30 mx-auto mb-2" />
              <p className="text-xs text-text-muted">
                {t('worldEditor.noWorldLore', 'No World Lore yet')}
              </p>
              <p className="text-[10px] text-text-muted/70 mt-1">
                {t('worldEditor.createLoreInBookCreator', 'Created in Book Creator')}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default WorldLoreNavigationPanel;
