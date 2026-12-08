'use client';

/**
 * WorldLoreSection - WorldLore display for the left column
 *
 * Shows WorldLore data read-only:
 * - Premise
 * - Rules (list with category badges)
 * - Places (list with name/description)
 * - Naming Conventions
 * - Facts (with source info)
 *
 * Empty state: "No World Lore yet. World Lore is created in Book Creator."
 *
 * @since World Editor Restructure
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Globe, Sparkles, ScrollText, MapPin, Tag, BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WorldLore, LoreRule, LorePlace, LoreFact } from '@/types/world-lore.types';

interface WorldLoreSectionProps {
  /** WorldLore data (null if not yet created) */
  worldLore: WorldLore | null;
  /** Whether WorldLore is loading */
  isLoading?: boolean;
}

/* ========== Category Badge Colors ========== */

const RULE_CATEGORY_COLORS: Record<string, string> = {
  magic: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
  physics: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  society: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  technology: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400',
  other: 'bg-highlight text-text-secondary',
};

const FACT_CATEGORY_COLORS: Record<string, string> = {
  name: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  event: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  relationship: 'bg-pink-500/10 text-pink-600 dark:text-pink-400',
  detail: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
};

/* ========== Sub-Components ========== */

const RuleItem: React.FC<{ rule: LoreRule }> = ({ rule }) => {
  const { t } = useTranslation();
  const categoryColor = RULE_CATEGORY_COLORS[rule.category] || RULE_CATEGORY_COLORS.other;

  return (
    <div className="flex items-start gap-3 py-2 px-3 rounded-lg bg-panel border border-border">
      <ScrollText className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <p className="text-sm text-text-primary">{rule.rule}</p>
        <div className="flex items-center gap-2 mt-1">
          <span className={cn('px-1.5 py-0.5 text-[9px] font-medium rounded uppercase tracking-wider', categoryColor)}>
            {rule.category}
          </span>
          {rule.immutable && (
            <span className="px-1.5 py-0.5 text-[9px] font-medium rounded uppercase tracking-wider bg-red-500/10 text-red-600 dark:text-red-400">
              {t('worldEditor.immutable', 'Core')}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

const PlaceItem: React.FC<{ place: LorePlace }> = ({ place }) => {
  return (
    <div className="flex items-start gap-3 py-2 px-3 rounded-lg bg-panel border border-border">
      <MapPin className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-primary">{place.name}</p>
        {place.description && (
          <p className="text-xs text-text-secondary mt-0.5">{place.description}</p>
        )}
      </div>
    </div>
  );
};

const FactItem: React.FC<{ fact: LoreFact }> = ({ fact }) => {
  const { t } = useTranslation();
  const categoryColor = FACT_CATEGORY_COLORS[fact.category] || FACT_CATEGORY_COLORS.detail;

  return (
    <div className="flex items-start gap-3 py-2 px-3 rounded-lg bg-panel border border-border">
      <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <p className="text-sm text-text-primary">{fact.fact}</p>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <span className={cn('px-1.5 py-0.5 text-[9px] font-medium rounded uppercase tracking-wider', categoryColor)}>
            {fact.category}
          </span>
          {fact.source && (
            <span className="text-[10px] text-text-muted">
              {t('worldEditor.factSource', 'Ep. {{episode}}', { episode: fact.source.episodeNumber })}
              {fact.source.sectionTitle && ` - ${fact.source.sectionTitle}`}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

/* ========== Main Component ========== */

export const WorldLoreSection: React.FC<WorldLoreSectionProps> = ({
  worldLore,
  isLoading,
}) => {
  const { t } = useTranslation();

  const hasLore = worldLore && (
    worldLore.premise ||
    worldLore.rules.length > 0 ||
    worldLore.places.length > 0 ||
    worldLore.facts.length > 0
  );

  // Loading state
  if (isLoading) {
    return (
      <div className="py-8 text-center">
        <div className="w-8 h-8 border-2 border-accent-violet/30 border-t-accent-violet rounded-full animate-spin mx-auto" />
        <p className="text-sm text-text-muted mt-3">
          {t('worldEditor.loadingLore', 'Loading world lore...')}
        </p>
      </div>
    );
  }

  // Empty state
  if (!hasLore) {
    return (
      <div className="py-8 text-center border-2 border-dashed border-border rounded-xl">
        <Globe className="w-12 h-12 text-text-muted/30 mx-auto mb-3" />
        <h4 className="text-sm font-medium text-text-muted">
          {t('worldEditor.noWorldLore', 'No World Lore yet')}
        </h4>
        <p className="text-xs text-text-muted/70 mt-1 max-w-xs mx-auto">
          {t('worldEditor.loreCreatedInBookCreator', 'World Lore is created in Book Creator when you generate your first story.')}
        </p>
        <div className="flex items-center justify-center gap-1.5 mt-3 text-[10px] text-text-muted/60">
          <BookOpen className="w-3 h-3" />
          <span>{t('worldEditor.openBookCreator', 'Open Book Creator to create')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex items-center gap-2">
        <Globe className="w-5 h-5 text-emerald-500" />
        <h3 className="text-lg font-semibold text-text-primary">
          {t('worldEditor.worldLore', 'World Lore')}
        </h3>
      </div>

      {/* Premise */}
      {worldLore.premise && (
        <div>
          <label className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2 block">
            {t('worldLore.field.premise', 'Premise')}
          </label>
          <div className="p-4 rounded-xl bg-panel border border-border">
            <p className="text-sm text-text-secondary italic whitespace-pre-wrap">
              &ldquo;{worldLore.premise}&rdquo;
            </p>
          </div>
        </div>
      )}

      {/* Rules */}
      {worldLore.rules.length > 0 && (
        <div>
          <label className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2 block flex items-center gap-2">
            <ScrollText className="w-3.5 h-3.5" />
            {t('worldLore.field.rules', 'Rules')}
            <span className="font-normal">({worldLore.rules.length})</span>
          </label>
          <div className="space-y-2">
            {worldLore.rules.map((rule) => (
              <RuleItem key={rule.id} rule={rule} />
            ))}
          </div>
        </div>
      )}

      {/* Places */}
      {worldLore.places.length > 0 && (
        <div>
          <label className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2 block flex items-center gap-2">
            <MapPin className="w-3.5 h-3.5" />
            {t('worldLore.field.places', 'Places')}
            <span className="font-normal">({worldLore.places.length})</span>
          </label>
          <div className="space-y-2">
            {worldLore.places.map((place) => (
              <PlaceItem key={place.id} place={place} />
            ))}
          </div>
        </div>
      )}

      {/* Naming Conventions */}
      {worldLore.namingConventions && (worldLore.namingConventions.characters || worldLore.namingConventions.places) && (
        <div>
          <label className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2 block flex items-center gap-2">
            <Tag className="w-3.5 h-3.5" />
            {t('worldLore.field.namingConventions', 'Naming Conventions')}
          </label>
          <div className="p-4 rounded-xl bg-panel border border-border space-y-2">
            {worldLore.namingConventions.characters && (
              <div>
                <span className="text-xs font-medium text-text-muted">
                  {t('worldEditor.characterNaming', 'Characters:')}
                </span>
                <p className="text-sm text-text-secondary">{worldLore.namingConventions.characters}</p>
              </div>
            )}
            {worldLore.namingConventions.places && (
              <div>
                <span className="text-xs font-medium text-text-muted">
                  {t('worldEditor.placeNaming', 'Places:')}
                </span>
                <p className="text-sm text-text-secondary">{worldLore.namingConventions.places}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Facts */}
      {worldLore.facts.length > 0 && (
        <div>
          <label className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2 block flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5" />
            {t('worldLore.field.facts', 'Discovered Facts')}
            <span className="font-normal">({worldLore.facts.length})</span>
          </label>
          <div className="space-y-2">
            {worldLore.facts.slice(0, 10).map((fact) => (
              <FactItem key={fact.id} fact={fact} />
            ))}
            {worldLore.facts.length > 10 && (
              <p className="text-xs text-text-muted text-center py-2">
                {t('worldEditor.moreFacts', '+{{count}} more facts', { count: worldLore.facts.length - 10 })}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default WorldLoreSection;
