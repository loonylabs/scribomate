/**
 * SmartOptionsBar Component
 *
 * Displays 3 AI-suggested follow-up options.
 * - Normal buttons alternate purple/cyan gradient
 * - 3rd option turns amber when showTopicSwitch is true
 * - Fades when user is typing (isFaded prop)
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface SmartOptionsBarProps {
  options: string[];
  onOptionClick: (option: string, index: number) => void;
  showTopicSwitch?: boolean;
  isFaded?: boolean;
  disabled?: boolean;
}

function getButtonClasses(index: number, showTopicSwitch: boolean, disabled: boolean): string {
  // Base classes for minimalist chips.
  // whitespace-nowrap only on md+: on mobile long AI suggestions must be able
  // to wrap within the button, otherwise a single long suggestion pushes the
  // flex row beyond the viewport (flex-wrap wraps between items, not inside).
  const base = 'px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 border max-w-full text-left md:whitespace-nowrap';

  // Disabled state
  if (disabled) {
    return cn(base, 'bg-highlight text-text-muted border-border cursor-not-allowed');
  }

  // 3rd option with topic-switch active
  if (index === 2 && showTopicSwitch) {
    return cn(base, 'bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800/50 hover:bg-amber-100');
  }

  // Normal alternating colors - but subtle
  if (index % 2 === 0) {
    // Even index (0, 2): purple-ish
    return cn(base, 'bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 border-purple-200 dark:border-purple-800/50 hover:bg-purple-100');
  } else {
    // Odd index (1): cyan-ish
    return cn(base, 'bg-cyan-50 dark:bg-cyan-900/20 text-cyan-600 dark:text-cyan-400 border-cyan-200 dark:border-cyan-800/50 hover:bg-cyan-100');
  }
}

export function SmartOptionsBar({
  options,
  onOptionClick,
  showTopicSwitch = false,
  isFaded = false,
  disabled = false,
}: SmartOptionsBarProps) {
  const { t } = useTranslation();

  if (options.length === 0) {
    return null;
  }

  return (
    <div
      className={cn(
        'flex flex-wrap gap-2 transition-opacity duration-200',
        isFaded && 'opacity-50'
      )}
    >
      {options.map((option, index) => (
        <button
          key={`${option}-${index}`}
          onClick={() => !disabled && onOptionClick(option, index)}
          disabled={disabled}
          className={getButtonClasses(index, showTopicSwitch, disabled)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

export default SmartOptionsBar;
