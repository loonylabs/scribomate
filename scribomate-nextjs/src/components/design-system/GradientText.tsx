'use client';

import React, { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface GradientTextProps {
  children: ReactNode;
  className?: string;
  animated?: boolean;
}

export const GradientText: React.FC<GradientTextProps> = ({
  children,
  className = '',
  animated = false,
}) => {
  return (
    <h1
      className={cn(
        'bg-gradient-to-b from-gray-900 to-gray-600',
        'dark:from-white dark:to-zinc-400',
        'bg-clip-text text-transparent',
        className
      )}
    >
      {children}
    </h1>
  );
};
