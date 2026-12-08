'use client';

/**
 * MomentDensityExtractButton
 *
 * Combined density selector + extract moments button.
 * Layout: [📊 Many ▼ | ✨ Extract Moments]
 * - Left section: Opens density dropdown (few / standard / many)
 * - Right section: Triggers moment extraction with selected density
 *
 * Follows the ModelSelectorSendButton pattern.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, ChevronDown, Loader2, RefreshCw, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MomentDensity } from '@/shared/types/tti.moment.types';
import { RichTooltip } from '@/components/shared/RichTooltip';

// ============================================
// DENSITY CONFIG
// ============================================

interface DensityOption {
  label: string;
  description: string;
  range: string;
}

const DENSITY_OPTIONS: Record<MomentDensity, DensityOption> = {
  few: { label: 'Few', description: 'Key scenes only', range: '2-3' },
  standard: { label: 'Standard', description: 'Distinct scenes', range: '4-5' },
  many: { label: 'Many', description: 'Rich coverage', range: '6-7' },
  maximum: { label: 'Maximum', description: 'Every visual beat', range: '8-9' },
};

const DENSITY_ORDER: MomentDensity[] = ['few', 'standard', 'many', 'maximum'];

const STORAGE_KEY = 'scribomate_moment_density';

// ============================================
// COMPONENT
// ============================================

interface MomentDensityExtractButtonProps {
  /** Callback when extract is triggered */
  onExtract: (density: MomentDensity) => void;
  /** Whether extraction is currently running */
  isExtracting: boolean;
  /** Disabled state (e.g., no content) */
  disabled?: boolean;
  /** Tooltip when disabled */
  disabledTitle?: string;
  /** Variant: 'cta' for first extract, 'secondary' for re-extract */
  variant?: 'cta' | 'secondary';
}

export const MomentDensityExtractButton: React.FC<MomentDensityExtractButtonProps> = ({
  onExtract,
  isExtracting,
  disabled = false,
  disabledTitle,
  variant = 'cta',
}) => {
  const { t } = useTranslation();
  const [density, setDensity] = useState<MomentDensity>('maximum');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Load stored preference
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY) as MomentDensity | null;
      if (stored && DENSITY_ORDER.includes(stored)) {
        setDensity(stored);
      }
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  const handleSelectDensity = useCallback((newDensity: MomentDensity) => {
    setDensity(newDensity);
    setIsDropdownOpen(false);
    try {
      localStorage.setItem(STORAGE_KEY, newDensity);
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  const handleExtract = () => {
    if (!isExtracting && !disabled) {
      onExtract(density);
    }
  };

  // Close dropdown on click outside
  useEffect(() => {
    if (!isDropdownOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDropdownOpen]);

  const isActionDisabled = isExtracting || disabled;
  const currentOption = DENSITY_OPTIONS[density];
  const isSecondary = variant === 'secondary';

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Combined Button */}
      <div
        className={cn(
          'inline-flex items-stretch rounded-2xl overflow-hidden',
          'border border-border/40',
          'bg-surface/80 shadow-sm backdrop-blur-sm',
          'transition-opacity duration-200',
          isActionDisabled && 'opacity-50'
        )}
        title={disabled ? disabledTitle : undefined}
      >
        {/* Density Selector Section */}
        <RichTooltip content={t('export.densityHint', 'Click to change extraction density')} size="compact">
        <button
          onClick={() => !disabled && setIsDropdownOpen(!isDropdownOpen)}
          disabled={disabled}
          className={cn(
            'flex items-center gap-1.5 px-3 py-2',
            'text-text-secondary hover:text-text-primary',
            'hover:bg-highlight',
            'transition-colors',
            disabled && 'cursor-not-allowed'
          )}
        >
          <Layers className="w-3.5 h-3.5 text-violet-500" strokeWidth={1.5} />
          <span className="text-[10px] font-bold tracking-widest uppercase whitespace-nowrap">
            {currentOption.label}
          </span>
          <ChevronDown className={cn(
            'w-3 h-3 text-text-muted transition-transform',
            isDropdownOpen && 'rotate-180'
          )} />
        </button>
        </RichTooltip>

        {/* Divider */}
        <div className="w-px bg-border/40" />

        {/* Extract Button Section */}
        <button
          onClick={handleExtract}
          disabled={isActionDisabled}
          className={cn(
            'flex items-center justify-center gap-2 px-4 py-2',
            'transition-all duration-300',
            isActionDisabled
              ? 'text-text-muted bg-highlight cursor-not-allowed opacity-40'
              : isSecondary
                ? 'text-text-primary hover:bg-highlight-hover active:scale-95'
                : 'bg-cta hover:bg-cta-hover text-text-on-cta active:scale-95'
          )}
        >
          {isExtracting ? (
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
          ) : isSecondary ? (
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
          ) : (
            <Sparkles className="w-4 h-4" strokeWidth={2} />
          )}
          <span className="text-[10px] font-bold tracking-[0.15em] uppercase">
            {isExtracting
              ? t('export.extracting', 'Extracting...')
              : isSecondary
                ? t('export.reExtractMoments', 'Re-extract')
                : t('export.extractMoments', 'Extract Moments')}
          </span>
        </button>
      </div>

      {/* Density Dropdown */}
      {isDropdownOpen && (
        <div className="absolute top-full left-0 mt-1.5 w-56 bg-panel rounded-xl shadow-lg border border-border z-50 overflow-hidden">
          <div className="p-1">
            {DENSITY_ORDER.map((d) => {
              const option = DENSITY_OPTIONS[d];
              const isActive = d === density;

              return (
                <button
                  key={d}
                  onClick={() => handleSelectDensity(d)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg',
                    'text-left transition-colors',
                    isActive
                      ? 'bg-violet-500/10 text-violet-600 dark:text-violet-400'
                      : 'text-text-primary hover:bg-highlight'
                  )}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{option.label}</span>
                      <span className="text-[10px] text-text-muted font-mono">
                        ({option.range})
                      </span>
                    </div>
                    <p className="text-xs text-text-muted mt-0.5">
                      {option.description}
                    </p>
                  </div>
                  {isActive && (
                    <div className="w-1.5 h-1.5 rounded-full bg-violet-500 flex-shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
