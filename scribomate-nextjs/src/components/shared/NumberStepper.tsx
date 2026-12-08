'use client';

/**
 * NumberStepper — labeled number input with −/+ buttons.
 *
 * Mobile-friendly numeric control for small integer ranges (e.g. chapter count,
 * brainstorming rounds). Combines a clamped <input type="number"> with two
 * stepper buttons that walk the value in single steps.
 */

import React from 'react';
import { Minus, Plus } from 'lucide-react';

export interface NumberStepperProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  decreaseAriaLabel: string;
  increaseAriaLabel: string;
  /** Hint shown below the row */
  hint?: string;
  disabled?: boolean;
}

export function NumberStepper({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  decreaseAriaLabel,
  increaseAriaLabel,
  hint,
  disabled = false,
}: NumberStepperProps) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));

  return (
    <div>
      <div className="flex items-center justify-between">
        <label className="text-sm text-text-secondary">{label}</label>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={decreaseAriaLabel}
            onClick={() => onChange(clamp(value - step))}
            disabled={disabled || value <= min}
            className="w-7 h-7 flex items-center justify-center rounded-md border border-border text-text-secondary hover:bg-highlight hover:text-text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <Minus className="w-3 h-3" />
          </button>
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            disabled={disabled}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (!isNaN(v)) onChange(clamp(v));
            }}
            className="w-10 bg-panel border border-border rounded-md px-1 py-1 text-sm text-text-primary text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:opacity-50 disabled:cursor-not-allowed"
          />
          <button
            type="button"
            aria-label={increaseAriaLabel}
            onClick={() => onChange(clamp(value + step))}
            disabled={disabled || value >= max}
            className="w-7 h-7 flex items-center justify-center rounded-md border border-border text-text-secondary hover:bg-highlight hover:text-text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>
      {hint && <p className="text-xs text-text-muted mt-1">{hint}</p>}
    </div>
  );
}
