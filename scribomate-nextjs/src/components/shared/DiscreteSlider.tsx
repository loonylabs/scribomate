'use client';

/**
 * DiscreteSlider — generic N-step snap slider.
 *
 * Used by ReasoningEffortSlider (4 steps, amber) and TemperatureSlider (3 steps, violet).
 * Invisible native range input for drag + keyboard; custom visual track + dot snap points.
 */

import React from 'react';
import { cn } from '@/lib/utils';

export interface DiscreteSliderStep<T extends string = string> {
  value: T;
  label: string;
}

export interface DiscreteSliderProps<T extends string = string> {
  steps: DiscreteSliderStep<T>[];
  value: T;
  onChange: (value: T) => void;
  accentColor?: 'violet' | 'amber';
  disabled?: boolean;
  /** Compact inline mode: label + small native slider, no dots/labels */
  compact?: boolean;
  /** aria-label for the hidden range input */
  ariaLabel?: string;
}

const ACCENT: Record<NonNullable<DiscreteSliderProps['accentColor']>, {
  dot: string;
  ring: string;
  label: string;
  compactTrack: string;
  compactThumb: string;
}> = {
  violet: {
    dot: 'bg-violet-600 dark:bg-violet-500',
    ring: 'ring-violet-600/30 dark:ring-violet-500/30',
    label: 'text-violet-600 dark:text-violet-400',
    compactTrack: 'from-violet-200 via-violet-400 to-violet-600 dark:from-violet-900 dark:via-violet-600 dark:to-violet-400',
    compactThumb: 'border-violet-500',
  },
  amber: {
    dot: 'bg-amber-500 dark:bg-amber-400',
    ring: 'ring-amber-500/30 dark:ring-amber-400/30',
    label: 'text-amber-600 dark:text-amber-400',
    compactTrack: 'from-amber-200 via-amber-400 to-orange-500 dark:from-amber-900 dark:via-amber-500 dark:to-orange-400',
    compactThumb: 'border-amber-500',
  },
};

export function DiscreteSlider<T extends string = string>({
  steps,
  value,
  onChange,
  accentColor = 'violet',
  disabled = false,
  compact = false,
  ariaLabel,
}: DiscreteSliderProps<T>) {
  const accent = ACCENT[accentColor];
  const maxIndex = steps.length - 1;
  const currentIndex = Math.max(0, steps.findIndex((s) => s.value === value));
  const currentLabel = steps[currentIndex]?.label ?? '';

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    const idx = parseInt(e.target.value, 10);
    const step = steps[idx];
    if (step) onChange(step.value);
  };

  if (compact) {
    return (
      <div className="flex items-center gap-2 min-w-[120px]">
        <span className="text-xs text-text-muted whitespace-nowrap">{currentLabel}</span>
        <input
          type="range"
          min={0}
          max={maxIndex}
          step={1}
          value={currentIndex}
          onChange={handleChange}
          disabled={disabled}
          className={cn(
            'w-16 h-1.5 rounded-full appearance-none cursor-pointer',
            `bg-gradient-to-r ${accent.compactTrack}`,
            '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5',
            '[&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md',
            `[&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:${accent.compactThumb} [&::-webkit-slider-thumb]:cursor-pointer`,
            '[&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full',
            '[&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow-md',
            `[&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:${accent.compactThumb} [&::-moz-range-thumb]:cursor-pointer`,
            disabled && 'opacity-50 cursor-not-allowed',
          )}
        />
      </div>
    );
  }

  return (
    <div className="relative pt-1 pb-6">
      {/* Track */}
      <div className="relative h-1.5 bg-highlight rounded-full">
        {/* Snap dots */}
        {steps.map((step, index) => {
          const isActive = currentIndex === index;
          const leftPercent = maxIndex === 0 ? 0 : (index / maxIndex) * 100;
          return (
            <button
              key={step.value}
              type="button"
              onClick={() => { if (!disabled) onChange(step.value); }}
              disabled={disabled}
              style={{ left: `${leftPercent}%` }}
              className={cn(
                'absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full transition-all',
                isActive
                  ? cn(accent.dot, 'scale-125 ring-4', accent.ring)
                  : 'bg-highlight-hover hover:bg-highlight',
                disabled ? 'cursor-not-allowed' : 'cursor-pointer',
              )}
              aria-label={step.label}
            />
          );
        })}
      </div>

      {/* Hidden range input — provides drag + keyboard support */}
      <input
        type="range"
        min={0}
        max={maxIndex}
        step={1}
        value={currentIndex}
        onChange={handleChange}
        disabled={disabled}
        className="absolute inset-0 w-full h-6 opacity-0 cursor-pointer"
        aria-label={ariaLabel ?? currentLabel}
      />

      {/* Step labels */}
      {steps.map((step, index) => {
        const isActive = currentIndex === index;
        const isFirst = index === 0;
        const isLast = index === maxIndex;
        const positionStyle: React.CSSProperties = isFirst
          ? { left: 0 }
          : isLast
            ? { right: 0 }
            : { left: `${(index / maxIndex) * 100}%`, transform: 'translateX(-50%)' };

        return (
          <button
            key={`label-${step.value}`}
            type="button"
            onClick={() => { if (!disabled) onChange(step.value); }}
            disabled={disabled}
            style={positionStyle}
            className={cn(
              'absolute top-5 text-xs transition-colors whitespace-nowrap',
              isActive ? cn(accent.label, 'font-medium') : 'text-text-muted hover:text-text-secondary',
              disabled ? 'cursor-not-allowed' : 'cursor-pointer',
            )}
          >
            {step.label}
          </button>
        );
      })}
    </div>
  );
}

export default DiscreteSlider;
