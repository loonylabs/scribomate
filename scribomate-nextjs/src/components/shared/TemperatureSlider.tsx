'use client';

/**
 * TemperatureSlider — 3-step slider (Balanced → Creative → Wild).
 * Thin wrapper around DiscreteSlider.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  TemperaturePreset,
  TEMPERATURE_PRESETS,
  TEMPERATURE_PRESET_ORDER,
} from '@/shared/types/model-config.types';
import { DiscreteSlider } from './DiscreteSlider';

interface TemperatureSliderProps {
  value: TemperaturePreset;
  onChange: (preset: TemperaturePreset) => void;
  compact?: boolean;
  showLabel?: boolean;
  disabled?: boolean;
}

function getPresetIndex(preset: TemperaturePreset): number {
  const index = TEMPERATURE_PRESET_ORDER.indexOf(preset);
  return index >= 0 ? index : 0;
}

export const TemperatureSlider: React.FC<TemperatureSliderProps> = ({
  value,
  onChange,
  compact = false,
  showLabel = true,
  disabled = false,
}) => {
  const { i18n } = useTranslation();
  const isGerman = i18n.language === 'de';

  const currentIndex = getPresetIndex(value);

  const steps = TEMPERATURE_PRESET_ORDER.map((preset) => ({
    value: preset,
    label: isGerman ? TEMPERATURE_PRESETS[preset].labelDe : TEMPERATURE_PRESETS[preset].label,
  }));

  if (compact) {
    return (
      <DiscreteSlider
        steps={steps}
        value={value}
        onChange={onChange}
        accentColor="violet"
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
            {isGerman ? 'Kreativität' : 'Creativity'}
          </span>
          <span className="text-xs font-medium text-violet-600 dark:text-violet-400">
            {steps[currentIndex]?.label}
          </span>
        </div>
      )}
      <DiscreteSlider
        steps={steps}
        value={value}
        onChange={onChange}
        accentColor="violet"
        disabled={disabled}
        ariaLabel={isGerman ? 'Kreativität' : 'Creativity'}
      />
    </div>
  );
};

export default TemperatureSlider;
