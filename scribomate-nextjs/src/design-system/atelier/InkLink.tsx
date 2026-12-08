import React from 'react';
import { cn } from '@/lib/utils/cn';

type Variant = 'primary' | 'danger' | 'cream';
type Size = 'sm' | 'md' | 'lg';

interface InkLinkProps {
  children: React.ReactNode;
  variant?: Variant;
  size?: Size;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  href?: string;
  className?: string;
  ariaLabel?: string;
  /** Tour/beacon target attribute (rendered as data-tour). */
  dataTour?: string;
}

const VARIANT_CLASS: Record<Variant, string> = {
  primary: 'text-violet-ink border-violet-ink',
  danger: 'text-burgundy border-burgundy',
  cream: 'text-surface border-surface',
};

const SIZE_CLASS: Record<Size, string> = {
  sm: 'text-sm pb-[1px]',
  md: 'text-[16px] pb-[2px]',
  lg: 'text-[18px] pb-[3px]',
};

export function InkLink({
  children,
  variant = 'primary',
  size = 'md',
  onClick,
  href,
  className,
  ariaLabel,
  dataTour,
}: InkLinkProps) {
  const sharedClass = cn(
    'inline-block font-serif italic font-medium border-b-[1.5px] bg-transparent',
    'transition-opacity hover:opacity-80 cursor-pointer',
    VARIANT_CLASS[variant],
    SIZE_CLASS[size],
    className,
  );

  if (href) {
    return (
      <a href={href} className={sharedClass} aria-label={ariaLabel} data-tour={dataTour}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} className={sharedClass} aria-label={ariaLabel} data-tour={dataTour}>
      {children}
    </button>
  );
}
