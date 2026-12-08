import React from 'react';
import { cn } from '@/lib/utils/cn';

interface MaterialSheetProps {
  children: React.ReactNode;
  className?: string;
  tilt?: number;        // degrees, default -0.5
  withFold?: boolean;   // adds a subtle horizontal fold-line
  foldAt?: string;      // CSS top value, default '46%'
}

export function MaterialSheet({
  children,
  className,
  tilt = -0.5,
  withFold = true,
  foldAt = '46%',
}: MaterialSheetProps) {
  return (
    <div
      className={cn(
        'relative bg-surface rounded-[3px]',
        className,
      )}
      style={{
        transform: `rotate(${tilt}deg)`,
        boxShadow:
          '0 20px 32px -14px rgba(60,40,20,.42), 0 1px 0 rgba(255,255,255,.6) inset',
      }}
    >
      {withFold && (
        <div
          aria-hidden="true"
          className="absolute left-0 right-0 pointer-events-none"
          style={{ top: foldAt, height: 1, background: 'rgba(100,80,50,.08)' }}
        />
      )}
      {children}
    </div>
  );
}
