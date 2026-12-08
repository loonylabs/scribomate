'use client';

/**
 * ModelSelectorSimple
 *
 * Tier-based model selector. Shows the active LLM model for each
 * `SimpleTier` slot (`superBudget` → "Flash Lite", `allround` → "Flash",
 * `premium` → "Pro"). Overspend warning fires when the user picks a
 * higher tier than the use case's `default`.
 *
 * Concrete model names come from `cfg_models.tier` via `/api/models`,
 * not from code constants.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, Brain, Sparkles, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  useModelSelection,
  ModelInfo,
  UseCase,
  BadgeType,
  TEMPERATURE_PRESETS,
  REASONING_EFFORT_PRESETS,
} from '@/lib/contexts/ModelSelectionContext';
import {
  SimpleTier,
  SIMPLE_TIER_ORDER,
} from '@/shared/types/model-config.types';
import {
  MODEL_BADGE_CONFIG,
  REASONING_BADGE_CONFIG,
} from '@/lib/config/badges.config';

// ---------------------------------------------------------------------------
// Quality stars with half-star support
// ---------------------------------------------------------------------------

type StarValue = 'full' | 'half' | 'empty';

function StarIcon({ value }: { value: StarValue }) {
  if (value === 'full') {
    return <span className="text-amber-400 text-xs leading-none select-none">★</span>;
  }
  if (value === 'empty') {
    return <span className="text-gray-300 dark:text-gray-600 text-xs leading-none select-none">★</span>;
  }
  return (
    <span className="relative inline-block text-xs leading-none select-none">
      <span className="text-gray-300 dark:text-gray-600">★</span>
      <span className="absolute inset-0 overflow-hidden" style={{ width: '50%' }}>
        <span className="text-amber-400">★</span>
      </span>
    </span>
  );
}

function QualityStars({ score }: { score: number }) {
  const starsFloat = (score / 10) * 5;
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.min(1, Math.max(0, starsFloat - (i - 1)));
        const value: StarValue = fill >= 0.75 ? 'full' : fill >= 0.25 ? 'half' : 'empty';
        return <StarIcon key={i} value={value} />;
      })}
    </div>
  );
}

// Cost-tier badges shown as the primary badge
const COST_BADGE_TYPES: BadgeType[] = ['super-budget', 'budget', 'premium'];

function getCostBadge(model: ModelInfo): BadgeType | null {
  const badges = model.display?.badges ?? [];
  return badges.find((b): b is BadgeType => COST_BADGE_TYPES.includes(b as BadgeType)) ?? null;
}

// ~Nx multiplier relative to cheapest model in the set; null for reference model
function computeCostMultiplier(model: ModelInfo, allModels: ModelInfo[]): number | null {
  const myPrice = model.pricing?.inputPerMillion;
  if (!myPrice) return null;
  const prices = allModels.map((m) => m.pricing?.inputPerMillion).filter((p): p is number => p != null);
  if (prices.length < 2) return null;
  const cheapest = Math.min(...prices);
  if (myPrice <= cheapest) return null;
  const ratio = myPrice / cheapest;
  if (ratio < 1.5) return 1;
  if (ratio < 3) return 2;
  if (ratio < 6) return 4;
  if (ratio < 10) return 8;
  return Math.round(ratio);
}
import {
  USE_CASE_MODEL_CONFIG,
  getAvailableTiersForUseCase,
} from '@/shared/config/model-availability.config';
import { Button } from '@/components/design-system';
import { TemperatureSlider } from '../TemperatureSlider';
import { ReasoningEffortSlider } from '../ReasoningEffortSlider';
import { ExpandableParameterControl } from '../ExpandableParameterControl';
import { cn } from '@/lib/utils';

interface ModelSelectorSimpleProps {
  isOpen: boolean;
  useCase: UseCase;
  onClose: () => void;
  onSelect: (modelName: string) => void;
}

const TIER_TO_INDEX = SIMPLE_TIER_ORDER;

/**
 * Get the active LLM model for each SimpleTier slot, in tier order
 * (superBudget → allround → premium). Filters by `available` whitelist
 * for the use case.
 */
function getSimpleModeModels(models: ModelInfo[], allowedTiers: SimpleTier[]): ModelInfo[] {
  return models
    .filter(
      (m) =>
        m.modelType === 'llm' &&
        m.tier !== null &&
        m.tier !== undefined &&
        allowedTiers.includes(m.tier as SimpleTier)
    )
    .sort(
      (a, b) =>
        (TIER_TO_INDEX[a.tier as SimpleTier] ?? 0) -
        (TIER_TO_INDEX[b.tier as SimpleTier] ?? 0)
    );
}

/**
 * ModelCard for simple selector - stars + cost badge + multiplier
 */
const SimpleModeCard: React.FC<{
  model: ModelInfo;
  isSelected: boolean;
  isDefault: boolean;
  locale: string;
  allModels: ModelInfo[];
  onSelect: () => void;
}> = ({ model, isSelected, isDefault, locale, allModels, onSelect }) => {
  const isGerman = locale === 'de';
  const llmCaps = model.capabilities as { reasoning?: boolean } | undefined;
  const hasReasoning = llmCaps?.reasoning === true;
  const costBadge = getCostBadge(model);
  const costBadgeConfig = costBadge ? MODEL_BADGE_CONFIG[costBadge] : null;
  const multiplier = computeCostMultiplier(model, allModels);

  // Display name lookup order: shortName → displayName → modelFamily → modelName
  const displayLabel =
    model.display?.shortName ??
    model.display?.displayName ??
    model.display?.modelFamily ??
    model.modelName;

  return (
    <button
      onClick={onSelect}
      data-testid={model.tier ? `model-tier-${model.tier}` : undefined}
      className={cn(
        "w-full text-left p-4 rounded-2xl transition-all duration-500 relative border",
        isSelected
          ? "border-violet-500/30 bg-violet-500/[0.02] shadow-lg ring-1 ring-violet-500/10"
          : isDefault
            ? "border-amber-500/30 bg-amber-500/[0.02] hover:border-amber-500/50"
            : "border-border/40 bg-card dark:bg-panel hover:border-violet-500/30"
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          {/* Model Name + Recommended Badge */}
          <div className="flex items-center gap-2 mb-2">
            <h3 className="font-serif font-bold text-text-primary truncate text-base tracking-tight">
              {displayLabel}
            </h3>
            {isDefault && (
              <span className="inline-flex items-center text-[8px] px-1.5 py-0.5 rounded-full font-bold bg-amber-500/10 border border-amber-500/20 text-amber-500 uppercase tracking-widest whitespace-nowrap">
                ⭐ {isGerman ? 'Empf.' : 'Rec.'}
              </span>
            )}
          </div>

          {/* Quality Stars */}
          {model.qualityScore != null && (
            <div className="flex items-center gap-1.5 mb-2">
              <QualityStars score={model.qualityScore} />
              <span className="text-[10px] text-text-muted">{isGerman ? 'Qualität' : 'Quality'}</span>
            </div>
          )}

          {/* Cost badge + reasoning badge + multiplier */}
          <div className="flex items-center gap-2 flex-wrap">
            {costBadgeConfig && (
              <span className={cn("text-[8px] px-2 py-0.5 rounded-full font-bold uppercase tracking-widest", costBadgeConfig.className)}>
                {isGerman ? costBadgeConfig.labelDe : costBadgeConfig.label}
              </span>
            )}
            {hasReasoning && (
              <span className={cn("inline-flex items-center gap-1 text-[8px] px-2 py-0.5 rounded-full font-bold uppercase tracking-widest", REASONING_BADGE_CONFIG.className)}>
                <Brain className="w-2.5 h-2.5" strokeWidth={2.5} />
                {isGerman ? REASONING_BADGE_CONFIG.labelDe : REASONING_BADGE_CONFIG.label}
              </span>
            )}
            {multiplier != null && (
              <span className="text-[10px] text-text-muted">
                · ~{hasReasoning ? `${multiplier}–${multiplier * 2}` : multiplier}× {isGerman ? 'teurer' : 'more'}
              </span>
            )}
          </div>

          {/* Description (localized) */}
          {(() => {
            const desc = model.display?.descriptions?.[locale] ?? model.display?.description;
            return desc ? <p className="text-[10px] text-text-muted mt-1.5 line-clamp-1 italic">{desc}</p> : null;
          })()}
        </div>

        {/* Selection Indicator */}
        <div
          className={cn(
            "flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all duration-500",
            isSelected
              ? "bg-violet-600 border-violet-600 shadow-lg shadow-violet-500/20"
              : "border-border bg-highlight"
          )}
        >
          {isSelected && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
        </div>
      </div>
    </button>
  );
};

export const ModelSelectorSimple: React.FC<ModelSelectorSimpleProps> = ({
  isOpen,
  useCase,
  onClose,
  onSelect,
}) => {
  const { t, i18n } = useTranslation();
  const {
    getSelectedModel,
    availableModels,
    isLoadingModels,
    getTemperaturePreset,
    setTemperaturePreset,
    getReasoningEffort,
    setReasoningEffort,
    supportsReasoning,
  } = useModelSelection();
  const [mounted, setMounted] = useState(false);
  const [expandedParameter, setExpandedParameter] = useState<'temperature' | 'reasoning' | null>(null);
  const [pendingModel, setPendingModel] = useState<string | null>(null);

  const useCaseConfig = USE_CASE_MODEL_CONFIG[useCase];
  const defaultTier: SimpleTier = useCaseConfig?.default ?? 'allround';
  const allowedTiers = useMemo(
    () => getAvailableTiersForUseCase(useCase),
    [useCase]
  );

  const selectedModelName = getSelectedModel(useCase);
  const currentTemperaturePreset = getTemperaturePreset(useCase);
  const currentReasoningEffort = getReasoningEffort(useCase);
  const modelSupportsReasoning = supportsReasoning(selectedModelName);

  // Handle client-side mounting for portal
  useEffect(() => {
    setMounted(true);
  }, []);

  // Reset pending model when modal closes
  useEffect(() => {
    if (!isOpen) setPendingModel(null);
  }, [isOpen]);

  // Get tier-based simple mode models (one per allowed tier slot)
  const simpleModeModels = useMemo(
    () => getSimpleModeModels(availableModels, allowedTiers),
    [availableModels, allowedTiers]
  );

  // Recommended model = the active model holding the default tier slot
  const recommendedModelInfo = useMemo(
    () => simpleModeModels.find((m) => m.tier === defaultTier),
    [simpleModeModels, defaultTier]
  );

  const handleSelect = (modelName: string) => {
    const model = simpleModeModels.find((m) => m.modelName === modelName);
    const modelTier = model?.tier as SimpleTier | undefined;
    if (
      modelTier &&
      SIMPLE_TIER_ORDER[modelTier] > SIMPLE_TIER_ORDER[defaultTier]
    ) {
      setPendingModel(modelName);
      return;
    }
    onSelect(modelName);
    onClose();
  };

  const handleConfirmPending = () => {
    if (pendingModel) {
      onSelect(pendingModel);
      onClose();
    }
  };

  const handleUseRecommended = () => {
    if (recommendedModelInfo) {
      onSelect(recommendedModelInfo.modelName);
      onClose();
    }
  };

  if (!isOpen || !mounted) return null;

  const isGerman = i18n.language === 'de';

  const pendingModelInfo = pendingModel ? simpleModeModels.find(m => m.modelName === pendingModel) : null;
  const overspendMultiplier = (() => {
    const proPrice = pendingModelInfo?.pricing?.inputPerMillion;
    const flashPrice = recommendedModelInfo?.pricing?.inputPerMillion;
    if (!proPrice || !flashPrice || flashPrice <= 0) return null;
    const ratio = proPrice / flashPrice;
    if (ratio < 1.5) return null;
    if (ratio < 3) return 2;
    if (ratio < 6) return 4;
    if (ratio < 10) return 8;
    return Math.round(ratio);
  })();

  const recommendedLabel =
    recommendedModelInfo?.display?.shortName ??
    recommendedModelInfo?.display?.displayName ??
    'Flash';
  const pendingLabel =
    pendingModelInfo?.display?.shortName ??
    pendingModelInfo?.display?.displayName ??
    'Pro';

  const modalContent = (
    <>
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[10000]"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="fixed inset-0 z-[10001] flex items-center justify-center p-6 animate-scale-in">
        <div className="bg-card dark:bg-panel rounded-[2.5rem] shadow-2xl max-w-md w-full max-h-[90vh] overflow-hidden flex flex-col border border-border/40">
          {/* Header - compact */}
          <div className="sticky top-0 bg-card dark:bg-panel border-b border-border/40 px-8 py-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
                {t('modelSelectorSimple.title', 'Choose Engine')}
              </h2>
              <button
                onClick={onClose}
                className="text-text-muted hover:text-text-primary p-2 rounded-full hover:bg-highlight transition-all"
                aria-label={t('common.close', 'Close')}
              >
                <X className="w-5 h-5" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {pendingModel ? (
            /* Overspend Warning Screen */
            <div className="px-8 py-10 flex flex-col items-center text-center gap-6 flex-1">
              <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
                <AlertTriangle className="w-8 h-8 text-amber-500" strokeWidth={1.5} />
              </div>
              <div className="space-y-3">
                <h3 className="text-xl font-serif font-bold text-text-primary tracking-tight">
                  {t('modelSelectorSimple.overspendWarning.title', `Really ${pendingLabel}?`)}
                </h3>
                <p className="text-sm text-text-secondary leading-relaxed">
                  {isGerman ? 'Für ' : 'For '}
                  <strong className="text-text-primary font-semibold">
                    {USE_CASE_MODEL_CONFIG[useCase]?.displayName ?? useCase}
                  </strong>
                  {isGerman
                    ? ` reicht ${recommendedLabel} vollständig aus — und ist deutlich schneller.`
                    : ` ${recommendedLabel} handles this fully — and is significantly faster.`}
                  {overspendMultiplier && (() => {
                    const pendingCaps = pendingModelInfo?.capabilities as { reasoning?: boolean } | undefined;
                    const hasReasoningPending = pendingCaps?.reasoning === true;
                    const label = hasReasoningPending
                      ? `~${overspendMultiplier}–${overspendMultiplier * 2}×`
                      : `~${overspendMultiplier}×`;
                    return isGerman
                      ? <> {pendingLabel} kostet außerdem <strong className="text-danger font-bold">{label} mehr</strong>.</>
                      : <> {pendingLabel} also costs <strong className="text-danger font-bold">{label} more</strong>.</>;
                  })()}
                </p>
              </div>
              <div className="w-full space-y-3 pt-2">
                <Button
                  variant="cta"
                  size="lg"
                  fullWidth
                  onClick={handleUseRecommended}
                >
                  {t('modelSelectorSimple.overspendWarning.useRecommended', `Use ${recommendedLabel} ✓`)}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  fullWidth
                  onClick={handleConfirmPending}
                >
                  {t('modelSelectorSimple.overspendWarning.confirm', `Use ${pendingLabel} anyway`)}
                </Button>
              </div>
            </div>
          ) : (
            <>
              {/* Content */}
              <div className="px-8 py-6 space-y-4 overflow-y-auto flex-1">
                {/* Parameter Controls - Temperature & Reasoning */}
                {!isLoadingModels && simpleModeModels.length > 0 && (
                  <div className="pb-4 mb-2 border-b border-border/20 space-y-1">
                    <span className="text-[10px] font-bold tracking-[0.2em] uppercase text-text-muted block mb-3">
                      {t('modelSelectorSimple.parameters', 'Parameters')}
                    </span>

                    {/* Temperature Control */}
                    <ExpandableParameterControl
                      icon={<Sparkles className="w-4 h-4" strokeWidth={2} />}
                      label={isGerman ? 'Kreativität' : 'Creativity'}
                      currentValueLabel={
                        isGerman
                          ? TEMPERATURE_PRESETS[currentTemperaturePreset].labelDe
                          : TEMPERATURE_PRESETS[currentTemperaturePreset].label
                      }
                      isExpanded={expandedParameter === 'temperature'}
                      onExpandedChange={(expanded) =>
                        setExpandedParameter(expanded ? 'temperature' : null)
                      }
                    >
                      <TemperatureSlider
                        value={currentTemperaturePreset}
                        onChange={(preset) => setTemperaturePreset(useCase, preset)}
                        showLabel={false}
                      />
                    </ExpandableParameterControl>

                    {/* Reasoning Effort Control - only if model supports it */}
                    {modelSupportsReasoning && (
                      <ExpandableParameterControl
                        icon={<Brain className="w-4 h-4" strokeWidth={2} />}
                        label={isGerman ? 'Denktiefe' : 'Thinking'}
                        currentValueLabel={
                          isGerman
                            ? REASONING_EFFORT_PRESETS[currentReasoningEffort].labelDe
                            : REASONING_EFFORT_PRESETS[currentReasoningEffort].label
                        }
                        isExpanded={expandedParameter === 'reasoning'}
                        onExpandedChange={(expanded) =>
                          setExpandedParameter(expanded ? 'reasoning' : null)
                        }
                      >
                        <ReasoningEffortSlider
                          value={currentReasoningEffort}
                          onChange={(effort) => setReasoningEffort(useCase, effort)}
                          showLabel={false}
                        />
                      </ExpandableParameterControl>
                    )}
                  </div>
                )}

                {isLoadingModels && (
                  <div className="text-center py-12">
                    <div className="inline-block animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-violet-500"></div>
                    <p className="mt-4 text-[10px] font-bold tracking-widest uppercase text-text-muted">
                      {t('modelSelectorSimple.loading', 'Loading Engines...')}
                    </p>
                  </div>
                )}

                {!isLoadingModels && simpleModeModels.length === 0 && (
                  <div className="text-center py-12 border-2 border-dashed border-border/20 rounded-3xl bg-highlight/30">
                    <p className="text-text-secondary font-light italic text-sm">
                      {t('modelSelectorSimple.noModels', 'No compatible engines discovered')}
                    </p>
                  </div>
                )}

                <div className="space-y-3">
                  {simpleModeModels.map((model) => (
                    <SimpleModeCard
                      key={model.modelName}
                      model={model}
                      isSelected={selectedModelName === model.modelName}
                      isDefault={model.tier === defaultTier}
                      locale={i18n.language}
                      allModels={simpleModeModels}
                      onSelect={() => handleSelect(model.modelName)}
                    />
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );

  return createPortal(modalContent, document.body);
};

export default ModelSelectorSimple;
