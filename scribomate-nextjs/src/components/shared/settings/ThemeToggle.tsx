'use client';

// src/components/shared/settings/ThemeToggle.tsx
import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/lib/contexts/ThemeContext';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';

interface ThemeToggleProps {
  size?: number;
  compact?: boolean;
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  size = 20,
  compact = false,
  className
}) => {
  const { mode, toggle } = useTheme();
  const [isHovered, setIsHovered] = React.useState(false);

  const label = `Switch theme (current: ${mode === 'dark' ? 'Dark' : 'Light'})`;

  return (
    <RichTooltip content={`Current: ${mode === 'dark' ? 'Dark Mode' : 'Light Mode'}`} size="compact">
      <button
        onClick={toggle}
        aria-label={label}
        className={cn(
          'p-2 rounded-full border border-border bg-highlight',
          'text-text-muted font-medium',
          'hover:text-text-primary hover:border-violet-500/50',
          'transition-all duration-300 cursor-pointer outline-none',
          'flex items-center justify-center min-w-[36px] min-h-[36px]',
          className
        )}
        style={{
          transition: 'all 0.3s ease',
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {mode === 'dark' ? (
          <Moon className="w-4 h-4" />
        ) : (
          <Sun className="w-4 h-4" />
        )}
      </button>
    </RichTooltip>
  );
};

export default ThemeToggle;
