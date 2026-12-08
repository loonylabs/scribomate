// src/components/design-system/IconButton.tsx
'use client';

import React, { memo } from 'react';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';

/**
 * IconButton - Compact icon-only buttons for panels and headers
 *
 * Two visual styles:
 * - outline (default): bg-highlight + border, hover changes text/border color
 * - tinted: Colored semi-transparent background (bg-primary/20), used for media controls
 *
 * Usage:
 * <IconButton variant="danger" size="sm" rounded="xl">
 *   <Trash2 className="w-3.5 h-3.5" />
 * </IconButton>
 *
 * // Tinted style for media controls:
 * <IconButton variant="primary" styleMode="tinted" size="lg" rounded="lg">
 *   <Play className="w-4 h-4" />
 * </IconButton>
 */

export type IconButtonSize = 'sm' | 'md' | 'lg';
export type IconButtonRounded = 'xl' | 'full' | 'lg';
export type IconButtonStyleMode = 'outline' | 'tinted';
export type IconButtonVariant =
  | 'primary'   // Violet - Edit, general actions
  | 'danger'    // Red - Delete, destructive
  | 'success'   // Green - Confirm, positive
  | 'accent'    // Orange - Highlight, attention
  | 'warning'   // Amber - Caution, pending
  | 'info'      // Cyan - View, info
  | 'cta'       // Mint - Primary action
  | 'nav'       // Violet - Navigation
  | 'muted';    // Neutral - Disabled look

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Color variant */
  variant?: IconButtonVariant;
  /** Visual style: outline (default) or tinted */
  styleMode?: IconButtonStyleMode;
  /** Button size: sm (28px), md (32px), lg (36px) */
  size?: IconButtonSize;
  /** Border radius: xl (rounded-xl), full (rounded-full), lg (rounded-lg) */
  rounded?: IconButtonRounded;
  /** Active state (for toggles like play/pause) */
  isActive?: boolean;
  /** Styled tooltip text (replaces native title=). Rendered via RichTooltip compact. */
  tooltip?: string;
  /** Icon element(s) */
  children: React.ReactNode;
}

// Size styles - fixed dimensions for consistent layout
const sizeStyles: Record<IconButtonSize, string> = {
  sm: 'w-7 h-7',   // 28px - Panel headers, compact UI
  md: 'w-8 h-8',   // 32px - Section steps
  lg: 'w-9 h-9',   // 36px - Audio controls, prominent
};

// Rounded styles
const roundedStyles: Record<IconButtonRounded, string> = {
  xl: 'rounded-xl',     // Action buttons (Edit, Delete)
  full: 'rounded-full', // Navigation buttons (Arrows, Jump)
  lg: 'rounded-lg',     // Audio controls
};

// Outline mode: Hover changes text and border color
const outlineHoverStyles: Record<IconButtonVariant, string> = {
  primary: 'hover:text-primary hover:border-primary/30',
  danger: 'hover:text-danger hover:border-danger/30',
  success: 'hover:text-success hover:border-success/30',
  accent: 'hover:text-accent hover:border-accent/30',
  warning: 'hover:text-warning hover:border-warning/30',
  info: 'hover:text-info hover:border-info/30',
  cta: 'hover:text-cta hover:border-cta/30',
  nav: 'hover:text-primary hover:border-primary/30',
  muted: '',
};

// Tinted mode: Colored semi-transparent backgrounds
const tintedStyles: Record<IconButtonVariant, string> = {
  primary: 'bg-primary/20 text-primary hover:bg-primary/30',
  danger: 'bg-danger/20 text-danger hover:bg-danger/30',
  success: 'bg-success/20 text-success hover:bg-success/30',
  accent: 'bg-accent/20 text-accent hover:bg-accent/30',
  warning: 'bg-warning/20 text-warning hover:bg-warning/30',
  info: 'bg-info/20 text-info hover:bg-info/30',
  cta: 'bg-cta/20 text-cta hover:bg-cta/30',
  nav: 'bg-primary/20 text-primary hover:bg-primary/30',
  muted: 'bg-highlight text-text-muted',
};

// Active state for tinted mode (solid background)
const tintedActiveStyles: Record<IconButtonVariant, string> = {
  primary: 'bg-primary text-text-on-primary',
  danger: 'bg-danger text-white',
  success: 'bg-success text-white',
  accent: 'bg-accent text-white',
  warning: 'bg-warning text-white',
  info: 'bg-info text-white',
  cta: 'bg-cta text-text-on-cta',
  nav: 'bg-primary text-text-on-primary',
  muted: 'bg-highlight text-text-muted',
};

function IconButtonComponent({
  variant = 'primary',
  styleMode = 'outline',
  size = 'sm',
  rounded = 'xl',
  isActive = false,
  tooltip,
  disabled,
  className,
  children,
  ...props
}: IconButtonProps) {

  const isOutline = styleMode === 'outline';
  const isTinted = styleMode === 'tinted';

  // Strip native title when tooltip is provided to avoid double tooltip
  const { title: _title, ...restProps } = props;
  const buttonProps = tooltip ? restProps : props;

  const button = (
    <button
      type="button"
      disabled={disabled}
      className={cn(
        // Layout
        'inline-flex items-center justify-center',
        // Size
        sizeStyles[size],
        // Rounded
        roundedStyles[rounded],
        // Style mode
        isOutline && [
          // Outline base style
          'bg-highlight border border-border',
          'text-text-muted',
          'hover:bg-highlight-hover',
          'shadow-sm',
          // Hover color changes
          outlineHoverStyles[variant],
        ],
        isTinted && [
          // Tinted style - no border, colored background
          isActive
            ? tintedActiveStyles[variant]
            : tintedStyles[variant],
        ],
        // Transitions
        'transition-all duration-200',
        // Disabled state
        disabled && 'opacity-50 cursor-not-allowed',
        className
      )}
      {...buttonProps}
    >
      {children}
    </button>
  );

  if (tooltip) {
    return (
      <RichTooltip content={tooltip} size="compact" position="top">
        {button}
      </RichTooltip>
    );
  }

  return button;
}

// Wrap with React.memo for performance optimization
export const IconButton = memo(IconButtonComponent);

export default IconButton;
