'use client';

import React from 'react';
import { BookOpen, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export type WhiteboardViewMode = 'reader' | 'chat';

export interface ViewModeToggleProps {
  value: WhiteboardViewMode;
  onChange: (next: WhiteboardViewMode) => void;
  readerLabel: string;
  chatLabel: string;
}

export function ViewModeToggle({ value, onChange, readerLabel, chatLabel }: ViewModeToggleProps) {
  const options: Array<{ id: WhiteboardViewMode; label: string; Icon: React.ElementType }> = [
    { id: 'reader', label: readerLabel, Icon: BookOpen },
    { id: 'chat', label: chatLabel, Icon: MessageCircle },
  ];

  return (
    <div
      role="tablist"
      aria-label={readerLabel + ' / ' + chatLabel}
      className="inline-flex items-center w-full rounded-xl bg-highlight border border-border p-1 gap-1"
    >
      {options.map(({ id, label, Icon }) => {
        const active = value === id;
        return (
          <button
            key={id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={cn(
              'flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold transition-all duration-200',
              active
                ? 'bg-panel text-text-primary shadow-sm'
                : 'text-text-muted hover:text-text-secondary hover:bg-highlight-hover'
            )}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default ViewModeToggle;
