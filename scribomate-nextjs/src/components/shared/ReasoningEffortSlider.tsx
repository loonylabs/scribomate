'use client';

/**
 * ReasoningEffortSlider — 4-step slider (Off → Light → Medium → Deep).
 * Thin wrapper around DiscreteSlider.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ReasoningEffort,
  REASONING_EFFORT_PRESETS,
  REASONING_EFFORT_ORDER,
  getReasoningEffortIndex,
  getReasoningEffortFromIndex,
} from '@/shared/types/model-config.types';
import { DiscreteSlider } from './DiscreteSlider';

interface ReasoningEffortSliderProps {
  value: ReasoningEffort;
  onChange: (value: ReasoningEffort) => void;
  compact?: boolean;
  showLabel?: boolean;
  disabled?: boolean;
}

export const ReasoningEffortSlider: React.FC<ReasoningEffortSliderProps> = ({
  value,
  onChange,
  compact = false,
  showLabel = true,
  disabled = false,
}) => {
  const { i18n } = useTranslation();
  const isGerman = i18n.language === 'de';

  const currentIndex = getReasoningEffortIndex(value);

  const steps = REASONING_EFFORT_ORDER.map((effort) => ({
    value: effort,
    label: isGerman ? REASONING_EFFORT_PRESETS[effort].labelDe : REASONING_EFFORT_PRESETS[effort].label,
  }));

  const handleChange = (newEffort: ReasoningEffort) => onChange(newEffort);

  if (compact) {
    return (
      <DiscreteSlider
        steps={steps}
        value={value}
        onChange={handleChange}
        accentColor="amber"
        disabled={disabled}
        compact
      />
    );
  }

  return (
    <div className="space-y-2">
      {showLabel && (
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-text-secondary">
            {isGerman ? 'Denktiefe' : 'Thinking Depth'}
          </span>
          <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
            {steps[currentIndex]?.label}
          </span>
        </div>
      )}
      <DiscreteSlider
        steps={steps}
        value={value}
        onChange={handleChange}
        accentColor="amber"
        disabled={disabled}
        ariaLabel={isGerman ? 'Denktiefe' : 'Thinking Depth'}
      />
    </div>
  );
};

export default ReasoningEffortSlider;
