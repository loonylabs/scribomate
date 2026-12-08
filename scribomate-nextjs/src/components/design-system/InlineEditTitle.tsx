'use client';

import React, { useRef, useState, useCallback } from 'react';
import { Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';

interface InlineEditTitleProps {
  /** Current title shown in read mode. */
  value: string;
  /** Called with the trimmed new value on confirm. Should throw on failure. */
  onSave: (newValue: string) => Promise<void>;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
}

/**
 * Inline-editable title: displays text + a pen icon (both clickable).
 * Switches to an <input> on activation; Enter/blur saves, Escape cancels.
 * On save failure the component stays in edit mode so the user can retry.
 */
export function InlineEditTitle({
  value,
  onSave,
  className,
  inputClassName,
  disabled = false,
}: InlineEditTitleProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);

  const enterEdit = useCallback(() => {
    if (disabled || isSaving) return;
    setDraft(value);
    setIsEditing(true);
  }, [value, disabled, isSaving]);

  const cancel = useCallback(() => {
    setIsEditing(false);
  }, []);

  const save = useCallback(async () => {
    if (isSavingRef.current) return;
    const trimmed = draft.trim();
    if (!trimmed || trimmed === value) {
      cancel();
      return;
    }
    isSavingRef.current = true;
    setIsSaving(true);
    try {
      await onSave(trimmed);
      setIsEditing(false);
    } catch {
      // keep edit mode open so user can retry or press Escape
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  }, [draft, value, onSave, cancel]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void save();
      } else if (e.key === 'Escape') {
        cancel();
      }
    },
    [save, cancel],
  );

  if (isEditing) {
    return (
      <input
        autoFocus
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={handleKeyDown}
        disabled={isSaving}
        className={cn(
          'bg-surface border border-accent-violet/50 rounded px-2 py-0.5',
          'text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-violet/40',
          'disabled:opacity-60 min-w-0',
          inputClassName,
        )}
      />
    );
  }

  return (
    <span className={cn('inline-flex items-center gap-1.5 min-w-0', className)}>
      <span
        role={disabled ? undefined : 'button'}
        tabIndex={disabled ? -1 : 0}
        onClick={disabled ? undefined : enterEdit}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) enterEdit();
        }}
        className={cn(
          'truncate',
          !disabled && 'cursor-text hover:text-accent-violet/80 transition-colors',
        )}
      >
        {value}
      </span>
      {!disabled && (
        <button
          type="button"
          onClick={enterEdit}
          aria-label={`${value} umbenennen`}
          className="shrink-0 p-0.5 rounded text-text-muted hover:text-accent-violet hover:bg-highlight-hover transition-colors"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
      )}
    </span>
  );
}
