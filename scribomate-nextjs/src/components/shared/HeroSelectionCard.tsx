'use client';

import React from 'react';
import { Check, Loader2, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type HeroSelectionCardVariant = 'portrait' | 'landscape';

export interface HeroSelectionCardProps {
  title: string;
  blurb: string;
  icon: LucideIcon;
  features?: string[];
  accentColor: string;
  tintColor: string;
  badge?: string | null;
  active?: boolean;
  disabled?: boolean;
  isLoading?: boolean;
  onPress: () => void;
  variant?: HeroSelectionCardVariant;
  className?: string;
}

/**
 * HeroSelectionCard — Authors-Workspace-inspired selection tile.
 *
 * Tinted hero-zone with a large Lucide icon, serif title, italic blurb,
 * and a dashed-divider feature strip. Two layouts:
 *   - portrait:  hero on top, body below (used 2-up on Mode-Type)
 *   - landscape: hero on the left, body on the right (used stacked on Strategy pages)
 */
export const HeroSelectionCard: React.FC<HeroSelectionCardProps> = ({
  title,
  blurb,
  icon: Icon,
  features = [],
  accentColor,
  tintColor,
  badge,
  active = false,
  disabled = false,
  isLoading = false,
  onPress,
  variant = 'portrait',
  className,
}) => {
  const isDisabled = disabled || isLoading;

  const baseFrame = cn(
    'group relative w-full overflow-hidden text-left transition-all duration-300',
    'bg-surface rounded-2xl',
    'border focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
    isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:-translate-y-0.5',
  );

  const dynamicBorder: React.CSSProperties = active
    ? {
        borderColor: `${accentColor}88`,
        boxShadow: `0 10px 24px -14px ${accentColor}aa, inset 0 0 0 1px ${accentColor}33`,
      }
    : {
        borderColor: 'var(--color-border-subtle)',
        boxShadow: `inset 0 0 0 1px var(--color-border-inset), 0 4px 10px -6px rgba(60,40,20,.08)`,
      };

  if (variant === 'landscape') {
    return (
      <button
        type="button"
        onClick={isDisabled ? undefined : onPress}
        disabled={isDisabled}
        className={cn(baseFrame, 'flex flex-row min-h-[112px]', className)}
        style={dynamicBorder}
      >
        {/* Hero zone — left */}
        <div
          className="flex-shrink-0 w-24 flex items-center justify-center relative"
          style={{
            background: active
              ? `linear-gradient(160deg, ${tintColor}, ${accentColor}1a)`
              : tintColor,
            borderRight: `1px solid ${accentColor}22`,
          }}
        >
          {isLoading ? (
            <Loader2 className="w-10 h-10 animate-spin" style={{ color: accentColor }} />
          ) : (
            <Icon
              className="w-11 h-11"
              style={{ color: accentColor, filter: `drop-shadow(0 4px 8px ${accentColor}33)` }}
              strokeWidth={1.5}
            />
          )}
        </div>

        {/* Body — right of hero zone */}
        <div className="flex-1 min-w-0 px-4 py-3 flex flex-col">
          {/* Title row with right-aligned badge + active indicator (top-aligned) */}
          <div className="flex items-start gap-2">
            <span
              className="font-serif font-medium text-[17px] leading-tight tracking-tight"
              style={{ color: 'var(--color-text-primary)' }}
            >
              {title}
            </span>
            {(badge || active) && (
              <span className="ml-auto inline-flex items-center gap-1.5 mt-0.5">
                {badge && (
                  <span
                    className="text-[8px] font-bold tracking-[0.22em] whitespace-nowrap"
                    style={{ color: accentColor }}
                  >
                    {badge}
                  </span>
                )}
                {active && (
                  <span
                    className="w-[18px] h-[18px] rounded-full flex items-center justify-center"
                    style={{ background: accentColor, color: 'var(--color-surface)' }}
                  >
                    <Check className="w-3 h-3" strokeWidth={2.5} />
                  </span>
                )}
              </span>
            )}
          </div>
          <p
            className="font-serif italic text-xs leading-snug mt-1 mb-2 line-clamp-2"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            {blurb}
          </p>
          {features.length > 0 && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-auto">
              {features.map((f) => (
                <span key={f} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-[3px] h-[3px] rounded-sm opacity-80"
                    style={{ background: accentColor }}
                  />
                  <span
                    className="text-[10px] tracking-wide"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {f}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      </button>
    );
  }

  // Portrait variant — hero on top, body below
  return (
    <button
      type="button"
      onClick={isDisabled ? undefined : onPress}
      disabled={isDisabled}
      className={cn(baseFrame, 'flex flex-col', className)}
      style={dynamicBorder}
    >
      {/* Hero zone — top */}
      <div
        className="relative flex items-center justify-center py-6 px-4"
        style={{
          background: active
            ? `linear-gradient(160deg, ${tintColor}, ${accentColor}1a)`
            : tintColor,
          borderBottom: `1px solid ${accentColor}22`,
        }}
      >
        {badge && (
          <span
            className="absolute top-2.5 right-3 text-[8px] font-bold tracking-[0.22em]"
            style={{ color: accentColor }}
          >
            {badge}
          </span>
        )}
        {active && (
          <span
            className="absolute top-2.5 left-3 w-[18px] h-[18px] rounded-full flex items-center justify-center"
            style={{ background: accentColor, color: 'var(--color-surface)' }}
          >
            <Check className="w-3 h-3" strokeWidth={2.5} />
          </span>
        )}
        {isLoading ? (
          <Loader2 className="w-12 h-12 animate-spin" style={{ color: accentColor }} />
        ) : (
          <Icon
            className="w-14 h-14"
            style={{ color: accentColor, filter: `drop-shadow(0 6px 12px ${accentColor}33)` }}
            strokeWidth={1.5}
          />
        )}
      </div>

      {/* Body */}
      <div className="px-4 pt-3.5 pb-1 flex-1">
        <div
          className="font-serif font-medium text-lg leading-tight tracking-tight"
          style={{ color: 'var(--color-text-primary)' }}
        >
          {title}
        </div>
        <p
          className="font-serif italic text-xs leading-snug mt-1.5"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          {blurb}
        </p>
      </div>

      {/* Feature strip */}
      {features.length > 0 && (
        <div
          className="px-4 pt-2.5 pb-3.5 mt-2 flex flex-col gap-1"
          style={{ borderTop: `1px dashed var(--color-border-subtle)` }}
        >
          {features.map((f) => (
            <div key={f} className="flex items-center gap-1.5">
              <span
                className="w-[3px] h-[3px] rounded-sm opacity-80"
                style={{ background: accentColor }}
              />
              <span
                className="text-[10.5px] tracking-wide"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {f}
              </span>
            </div>
          ))}
        </div>
      )}
    </button>
  );
};

export default HeroSelectionCard;
