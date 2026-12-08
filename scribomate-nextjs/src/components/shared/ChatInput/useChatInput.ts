// src/components/shared/ChatInput/useChatInput.ts
'use client';

import { useRef, useEffect, useCallback, KeyboardEvent } from 'react';

interface UseChatInputOptions {
  minHeight?: number;
  maxHeight?: number;
  autoExpand?: boolean;
  submitOnEnter?: boolean;
  promptRequired?: boolean;
  disabled?: boolean;
  loading?: boolean;
  value: string;
  onSubmit: () => void;
  onHeightChange?: (height: number) => void;
}

export function useChatInput({
  minHeight = 44,
  maxHeight = 200,
  autoExpand = true,
  submitOnEnter = true,
  promptRequired = true,
  disabled = false,
  loading = false,
  value,
  onSubmit,
  onHeightChange,
}: UseChatInputOptions) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Calculate if submit is disabled
  const isSubmitDisabled = disabled || loading || (promptRequired && !value.trim());

  // Adjust height based on content
  const adjustHeight = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea || !autoExpand) return;

    // Reset if empty
    if (!value.trim()) {
      textarea.style.height = `${minHeight}px`;
      onHeightChange?.(minHeight);
      return;
    }

    // Reset to auto to get accurate scrollHeight
    textarea.style.height = 'auto';

    // Calculate new height within constraints
    const scrollHeight = textarea.scrollHeight;
    const newHeight = Math.max(minHeight, Math.min(scrollHeight, maxHeight));

    textarea.style.height = `${newHeight}px`;
    onHeightChange?.(newHeight);
  }, [autoExpand, minHeight, maxHeight, value, onHeightChange]);

  // Adjust on value change
  useEffect(() => {
    adjustHeight();
  }, [value, adjustHeight]);

  // Handle submit
  const handleSubmit = useCallback(() => {
    if (!isSubmitDisabled) {
      onSubmit();
    }
  }, [isSubmitDisabled, onSubmit]);

  // Handle keyboard events
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      // Enter without Shift = Submit
      if (e.key === 'Enter' && !e.shiftKey && submitOnEnter) {
        if (value.trim() && !disabled && !loading) {
          e.preventDefault(); // Prevent new line
          onSubmit();
        } else if (!value.trim()) {
          e.preventDefault(); // Prevent new line if empty
        }
      }
      // Shift+Enter = New line (default behavior, don't prevent)
    },
    [submitOnEnter, value, disabled, loading, onSubmit]
  );

  return {
    textareaRef,
    adjustHeight,
    handleKeyDown,
    handleSubmit,
    isSubmitDisabled,
  };
}

export default useChatInput;
