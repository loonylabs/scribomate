// src/components/shared/ChatInput/ChatInput.tsx
'use client';

/**
 * ChatInput - ChatGPT-style prompt input with auto-expanding textarea
 * Features:
 * - Auto-expanding height (1-4 lines)
 * - Enter = Submit, Shift+Enter = New line
 * - Inline circular send button
 * - Loading states and disabled logic
 * - Dark mode support
 * - Whiteboard prompt override support with auto-fill and badge
 * - Optional textarea ref callback for external caret tracking
 */
import React, { useState, useEffect, useRef, RefObject } from 'react';
import { Send, Loader2, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useChatInput } from './useChatInput';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logging';

export interface ChatInputProps {
  // Core props
  value: string;
  onChangeText: (value: string) => void;
  onSubmit: () => void;

  // Behavior
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  autoFocus?: boolean;

  // ChatGPT features
  submitOnEnter?: boolean;
  autoExpand?: boolean;
  promptRequired?: boolean;

  // Constraints
  minHeight?: number;
  maxHeight?: number;
  maxLength?: number;

  // Styling
  variant?: 'default' | 'bordered' | 'minimal';
  /** Position of submit button: 'inside' (ChatGPT style), 'outside' (below input), or 'none' (hidden, for external submit) */
  submitButtonPosition?: 'inside' | 'outside' | 'none';

  // Whiteboard integration
  /** Suggested prompt from whiteboard extraction - will auto-fill on mount/step change */
  suggestedPrompt?: string;
  /** Step key to track auto-fill state per step */
  stepKey?: string;
  /** Show "From Whiteboard" badge when prompt matches suggestion */
  showWhiteboardBadge?: boolean;

  // Accessibility
  accessibilityLabel?: string;
  accessibilityHint?: string;

  /** Additional classes for the textarea */
  className?: string;

  /** Callback to receive textarea ref for external tracking (e.g., caret position) */
  onTextareaRef?: (ref: RefObject<HTMLTextAreaElement | null>) => void;

  /** Called when the textarea gains focus (in addition to internal focus tracking) */
  onFocus?: () => void;
  /** Called when the textarea loses focus */
  onBlur?: () => void;
}

export function ChatInput({
  // Core props
  value,
  onChangeText,
  onSubmit,

  // Behavior
  placeholder = '',
  disabled = false,
  loading = false,
  autoFocus = false,

  // ChatGPT features
  submitOnEnter = true,
  autoExpand = true,
  promptRequired = true,

  // Constraints
  minHeight = 44,
  maxHeight = 200,
  maxLength,

  // Styling
  variant = 'default',
  submitButtonPosition = 'inside',

  // Whiteboard integration
  suggestedPrompt,
  stepKey,
  showWhiteboardBadge = true,

  // Accessibility
  accessibilityLabel = 'Message input',
  accessibilityHint,

  // Custom styling
  className,

  // Ref callback
  onTextareaRef,

  // Focus callbacks
  onFocus,
  onBlur,
}: ChatInputProps) {
  const { t } = useTranslation();
  const [isFocused, setIsFocused] = useState(false);

  /**
   * Step-aware auto-fill tracking for whiteboard suggestions
   * Tracks which steps have been auto-filled to prevent re-filling when user
   * navigates back to a step. Once a step is auto-filled, it won't re-fill
   * even if user manually clears it - this respects the user's decision.
   */
  const hasAutoFilledRef = useRef<Set<string>>(new Set());
  const prevStepRef = useRef<string | undefined>(undefined);

  // Step-aware auto-fill from suggested prompt
  useEffect(() => {
    const stepChanged = stepKey !== prevStepRef.current;
    prevStepRef.current = stepKey;

    // Only auto-fill when:
    // 1. Step changed (or first mount)
    // 2. Has suggestion
    // 3. Prompt is empty
    // 4. Haven't already auto-filled this step
    if (stepChanged && stepKey && suggestedPrompt && !value.trim()) {
      if (!hasAutoFilledRef.current.has(stepKey)) {
        logger.debug('Auto-filling step', { context: 'ChatInput', metadata: { stepKey, promptPreview: suggestedPrompt.substring(0, 50) + '...' } });
        onChangeText(suggestedPrompt);
        hasAutoFilledRef.current.add(stepKey);
      }
    }
  }, [stepKey, suggestedPrompt, value, onChangeText]);

  // Check if current value matches the suggested prompt (for badge display)
  const isUsingSuggestedPrompt = suggestedPrompt && value === suggestedPrompt;

  // Use hook for auto-expand and keyboard handling
  const { textareaRef, handleKeyDown, handleSubmit, isSubmitDisabled } = useChatInput({
    minHeight,
    maxHeight,
    autoExpand,
    submitOnEnter,
    promptRequired,
    disabled,
    loading,
    value,
    onSubmit,
  });

  // Expose textarea ref to parent for external tracking (e.g., caret position)
  useEffect(() => {
    if (onTextareaRef) {
      onTextareaRef(textareaRef);
    }
  }, [onTextareaRef, textareaRef]);

  // Get variant classes
  const getVariantClasses = () => {
    const baseClasses = 'w-full p-3 rounded-lg resize-none transition-all duration-300';
    const focusClasses = 'focus:outline-none focus:ring-2 focus:ring-purple-500/50';
    const disabledClasses = disabled ? 'opacity-50 cursor-not-allowed' : '';
    const glassClasses = 'backdrop-blur-md';

    switch (variant) {
      case 'minimal':
        return cn(baseClasses, focusClasses, disabledClasses, 'bg-transparent border-0');

      case 'bordered':
        return cn(
          baseClasses,
          focusClasses,
          disabledClasses,
          glassClasses,
          'bg-surface/90 border',
          isFocused || value.trim()
            ? 'border-purple-500'
            : 'border-border/50'
        );

      default:
        return cn(
          baseClasses,
          focusClasses,
          disabledClasses,
          glassClasses,
          'bg-surface/90 dark:bg-white/5 border border-border/50'
        );
    }
  };

  // Render submit button
  const renderSubmitButton = () => {
    const ButtonContent = loading ? (
      <Loader2 className="w-4 h-4 animate-spin" />
    ) : (
      <Send className="w-4 h-4" />
    );

    if (submitButtonPosition === 'outside') {
      return (
        <button
          onClick={handleSubmit}
          disabled={isSubmitDisabled}
          className={cn(
            'w-full px-6 py-3 flex items-center justify-center gap-2',
            'transition-all duration-300 rounded-xl font-semibold text-white',
            isSubmitDisabled
              ? 'bg-text-muted cursor-not-allowed opacity-60'
              : 'bg-gradient-to-r from-indigo-600 to-purple-600 dark:from-purple-600 dark:to-cyan-600 hover:shadow-lg hover:scale-[1.02] active:scale-[0.98]'
          )}
          aria-label="Send message"
          aria-disabled={isSubmitDisabled}
        >
          {ButtonContent}
        </button>
      );
    }

    // Inside button (ChatGPT style)
    return (
      <button
        onClick={handleSubmit}
        disabled={isSubmitDisabled}
        className={cn(
          'w-8 h-8 flex items-center justify-center rounded-full shadow-md',
          'transition-all duration-300 text-white',
          isSubmitDisabled
            ? 'bg-text-muted cursor-not-allowed opacity-60'
            : 'bg-gradient-to-r from-indigo-600 to-purple-600 dark:from-purple-600 dark:to-cyan-600 hover:shadow-[0_0_20px_rgba(139,92,246,0.4)] hover:scale-[1.02] active:scale-[0.98]'
        )}
        aria-label="Send message"
        aria-disabled={isSubmitDisabled}
      >
        {ButtonContent}
      </button>
    );
  };

  return (
    <div className="space-y-3">
      {/* Whiteboard Badge - Show when using suggested prompt (not yet edited) */}
      {showWhiteboardBadge && isUsingSuggestedPrompt && (
        <div className="flex items-center justify-end">
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-gradient-to-r from-purple-500 to-cyan-500 rounded-full shadow-sm"
            role="status"
            aria-label={t('bookCreator.fromWhiteboard', 'From Whiteboard')}
          >
            <Sparkles className="w-3 h-3 text-white" />
            <span className="text-xs font-semibold text-white">
              {t('bookCreator.fromWhiteboard', 'From Whiteboard')}
            </span>
          </div>
        </div>
      )}

      {/* Input container */}
      <div className={submitButtonPosition === 'inside' ? 'relative' : ''}>
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChangeText(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            setIsFocused(true);
            onFocus?.();
          }}
          onBlur={() => {
            setIsFocused(false);
            onBlur?.();
          }}
          placeholder={placeholder}
          disabled={disabled}
          autoFocus={autoFocus}
          maxLength={maxLength}
          rows={1}
          className={cn(
            getVariantClasses(),
            submitButtonPosition === 'inside' ? 'pr-12' : 'pr-3',
            'text-text-primary',
            'placeholder-text-muted',
            'box-border',
            className
          )}
          style={{
            minHeight: `${minHeight}px`,
            maxHeight: autoExpand ? `${maxHeight}px` : `${minHeight}px`,
            overflowY: 'hidden',
            overflowX: 'hidden',
          }}
          aria-label={accessibilityLabel}
          title={accessibilityHint}
        />

        {/* Inline button */}
        {submitButtonPosition === 'inside' && (
          <div className="absolute bottom-[14px] right-2">{renderSubmitButton()}</div>
        )}
      </div>

      {/* Outside button */}
      {submitButtonPosition === 'outside' && renderSubmitButton()}
    </div>
  );
}

export default ChatInput;
