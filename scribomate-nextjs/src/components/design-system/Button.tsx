// src/components/design-system/Button.tsx
'use client';

import React, { memo } from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant =
  | 'cta'           // Mint solid - Primary actions ("Do it now")
  | 'nav'           // Violet solid - Navigation ("Go there")
  | 'primary'       // Violet semi-transparent - Secondary actions
  | 'secondary'     // Neutral with border - Tertiary actions
  | 'accent'        // Orange semi-transparent - Attention
  | 'success'       // Green semi-transparent - Positive actions
  | 'danger'        // Red semi-transparent - Destructive actions
  | 'ghost'         // Transparent - Minimal footprint
  | 'gradientPurple'
  | 'gradientGreen'
  | 'gradientOrange';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'xl' | 'icon';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  fullWidth?: boolean;
  uppercase?: boolean;
  children: React.ReactNode;
}

/**
 * Design System Button Component
 *
 * Semantic Color Strategy (Variant C - Hybrid):
 * - cta: Mint solid - Primary actions ("Do it now" - Send, Download, Continue)
 * - nav: Violet solid - Navigation ("Go there" - Arrow buttons, page links)
 * - primary: Violet semi-transparent - Secondary actions
 * - accent: Orange semi-transparent - Attention, highlights
 * - secondary: Neutral with border - Tertiary/cancel actions
 * - success: Green semi-transparent - Positive confirmations
 * - danger: Red semi-transparent - Destructive actions
 * - ghost: Transparent - Minimal footprint
 * - gradientPurple: Purple→Cyan - Premium/Admin features
 * - gradientGreen: Green→Emerald - Payout/Success actions
 * - gradientOrange: Orange→Amber - Accent premium actions
 */
// Exported for use by IconButton - shared color definitions
export const variantStyles: Record<ButtonVariant, string> = {
  // Mint CTA - Primary actions ("Do it now")
  // Uses semantic tokens: bg-cta, hover:bg-cta-hover, text-text-on-cta
  cta: cn(
    'border border-transparent',
    'bg-cta hover:bg-cta-hover',
    'text-text-on-cta',
    'shadow-lg hover:shadow-xl hover:shadow-cta/20',
    'hover:scale-[1.02] active:scale-[0.98]'
  ),
  // Violet Navigation - "Go there" buttons (arrows, page links)
  // Uses semantic tokens: bg-primary, hover:bg-primary-hover
  nav: cn(
    'border border-transparent',
    'bg-primary hover:bg-primary-hover',
    'text-text-on-primary',
    'shadow-lg hover:shadow-xl hover:shadow-primary/20',
    'hover:scale-[1.02] active:scale-[0.98]'
  ),
  // Violet semi-transparent - Secondary actions
  primary: cn(
    'border border-primary/50',
    'bg-primary/15 dark:bg-primary/10',
    'hover:bg-primary/25 dark:hover:bg-primary/20',
    'text-primary'
  ),
  // Orange Accent - Attention, highlights (semi-transparent)
  accent: cn(
    'border border-accent/50',
    'bg-accent/15 dark:bg-accent/10',
    'hover:bg-accent/25 dark:hover:bg-accent/20',
    'text-accent'
  ),
  // Neutral secondary - Tertiary actions
  secondary: cn(
    'border border-border',
    'bg-transparent',
    'hover:bg-highlight',
    'text-text-muted'
  ),
  // Success green (semi-transparent)
  success: cn(
    'border border-success/50',
    'bg-success/15 dark:bg-success/10',
    'hover:bg-success/25 dark:hover:bg-success/20',
    'text-success'
  ),
  // Danger red (semi-transparent)
  danger: cn(
    'border border-danger/50',
    'bg-danger/15 dark:bg-danger/10',
    'hover:bg-danger/25 dark:hover:bg-danger/20',
    'text-danger'
  ),
  // Ghost - minimal footprint
  ghost: cn(
    'border border-transparent',
    'bg-transparent',
    'hover:bg-highlight',
    'text-text-secondary'
  ),
  // Gradient Purple→Cyan - Premium/Admin actions
  gradientPurple: cn(
    'border border-transparent',
    'bg-gradient-to-r from-primary to-secondary',
    'hover:from-primary-hover hover:to-secondary-hover',
    'text-text-on-primary',
    'shadow-lg hover:shadow-xl hover:shadow-primary/25'
  ),
  // Gradient Green→Emerald - Success/Payout actions
  gradientGreen: cn(
    'border border-transparent',
    'bg-gradient-to-r from-success to-emerald-500',
    'hover:from-green-700 hover:to-emerald-600',
    'text-white',
    'shadow-lg hover:shadow-xl hover:shadow-success/25'
  ),
  // Gradient Orange→Amber - Accent premium actions
  gradientOrange: cn(
    'border border-transparent',
    'bg-gradient-to-r from-accent to-amber-500',
    'hover:from-accent-hover hover:to-amber-600',
    'text-white',
    'shadow-lg hover:shadow-xl hover:shadow-accent/25'
  ),
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-2.5 py-1 text-xs gap-1',
  md: 'px-3 py-1.5 text-sm gap-1.5',
  lg: 'px-4 py-2.5 text-sm gap-2',
  xl: 'px-8 py-4 text-sm gap-3',
  icon: 'p-2',
};

function ButtonComponent({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  fullWidth = false,
  uppercase = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || isLoading;

  return (
    <button
      type="button"
      disabled={isDisabled}
      className={cn(
        'inline-flex items-center justify-center rounded-lg font-medium transition-all',
        variantStyles[variant],
        sizeStyles[size],
        fullWidth && 'w-full',
        uppercase && 'tracking-[0.2em] uppercase font-bold',
        isDisabled && 'opacity-50 cursor-not-allowed',
        className
      )}
      {...props}
    >
      {isLoading ? (
        <>
          <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
          {size !== 'icon' && <span>Loading...</span>}
        </>
      ) : (
        children
      )}
    </button>
  );
}

// Wrap with React.memo for performance optimization
export const Button = memo(ButtonComponent);

export default Button;
