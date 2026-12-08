'use client';

/**
 * ModelSelectorButton
 *
 * Compact trigger button that opens the tier-based ModelSelectorSimple.
 * Displays the currently selected model's `display.shortName`
 * (e.g. "Flash Lite", "Flash", "Pro") with a fallback chain to
 * `displayName` and `modelName`.
 *
 * The legacy advanced selector with quality-tier tabs has been removed
 * (see 20260509 cfg_models tier refactor).
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, ChevronDown } from 'lucide-react';
import { ModelSelectorSimple } from './ModelSelector/ModelSelectorSimple';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { useModelSelection, UseCase } from '@/lib/contexts/ModelSelectionContext';
import { useUserRole } from '@/lib/hooks/useUserRole';

interface ModelSelectorButtonProps {
  useCase: UseCase;
  onModelChange?: (modelName: string) => void;
  compact?: boolean;
  variant?: 'header' | 'inline';
}

export const ModelSelectorButton: React.FC<ModelSelectorButtonProps> = ({
  useCase,
  onModelChange,
  compact = false,
  variant = 'header',
}) => {
  const { t } = useTranslation();
  const { isAdmin } = useUserRole();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { getSelectedModel, getModelInfo, setSelectedModel } = useModelSelection();

  // Non-admin: model selection is locked to the use-case defaults — hide the
  // selector trigger entirely (this component is a pure selector, no send).
  if (!isAdmin) return null;

  const selectedModel = getSelectedModel(useCase);
  const selectedModelInfo = selectedModel ? getModelInfo(selectedModel) : null;

  const handleSelectModel = (modelName: string) => {
    setSelectedModel(useCase, modelName);
    onModelChange?.(modelName);
  };

  // Display name: shortName → displayName → modelFamily → modelName fallback
  const displayName =
    selectedModelInfo?.display?.shortName ??
    selectedModelInfo?.display?.displayName ??
    selectedModelInfo?.display?.modelFamily ??
    selectedModel?.split('-').slice(0, 2).join(' ') ??
    'Model';

  // Variant-specific styling
  const variantClasses = variant === 'header'
    ? 'bg-violet-500/10 border-violet-500/20 text-violet-500 hover:bg-violet-500/20 rounded-full'
    : 'bg-highlight border-border/40 text-text-secondary hover:text-text-primary rounded-xl';

  const compactClasses = compact
    ? 'px-2 py-1 text-[10px]'
    : 'px-3 py-1.5 text-[10px] font-bold tracking-widest uppercase';

  return (
    <>
      <RichTooltip content={t('modelSelector.changeHint', 'Click to change AI model')} size="compact">
        <button
          onClick={() => setIsModalOpen(true)}
          data-testid="model-selector-button"
          className={`
            flex items-center gap-2 border
            transition-all duration-300
            ${variantClasses}
            ${compactClasses}
          `}
        >
          <Bot className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} strokeWidth={1.5} />
          <span className="whitespace-nowrap">
            {displayName}
          </span>
          <ChevronDown className="w-3 h-3 opacity-60" />
        </button>
      </RichTooltip>

      <ModelSelectorSimple
        isOpen={isModalOpen}
        useCase={useCase}
        onClose={() => setIsModalOpen(false)}
        onSelect={handleSelectModel}
      />
    </>
  );
};

export default ModelSelectorButton;
