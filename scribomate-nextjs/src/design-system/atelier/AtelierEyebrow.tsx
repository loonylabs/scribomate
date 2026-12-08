import React from 'react';
import { cn } from '@/lib/utils/cn';

type Tone = 'ink' | 'text2' | 'muted';

interface AtelierEyebrowProps {
  children: React.ReactNode;
  tone?: Tone;
  className?: string;
}

const TONE_CLASS: Record<Tone, string> = {
  ink: 'text-violet-ink',
  text2: 'text-text-secondary',
  muted: 'text-text-muted',
};

export function AtelierEyebrow({ children, tone = 'ink', className }: AtelierEyebrowProps) {
  return (
    <div
      className={cn(
        'text-[10px] font-bold uppercase font-sans',
        TONE_CLASS[tone],
        className,
      )}
      style={{ letterSpacing: '0.26em' }}
    >
      {children}
    </div>
  );
}
