/**
 * CommandInput - Reusable input shell with ChatInput + ModelSelectorSendButton
 *
 * Extracted from WhiteboardConversationArea for reuse across:
 * - Whiteboard conversation
 * - Book Creator steps
 * - Any other AI-powered input contexts
 *
 * Features:
 * - ChatInput with auto-expanding textarea
 * - ModelSelectorSendButton with combined model selector + send action
 * - Optional footer slot (for SmartOptionsBar, etc.)
 * - Optional overlay (for loading states like extraction)
 * - Whiteboard design tokens
 * - Caret-aware button transparency (button fades when cursor overlaps)
 */

'use client';

import React, { useState, useRef, useEffect, useCallback, RefObject } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ChatInput } from '@/components/shared/ChatInput';
import { ModelSelectorSendButton } from '@/components/shared/ModelSelectorSendButton';
import { useCaretOverlap, type CaretZoneConfig } from '@/lib/hooks/useCaretOverlap';
import { cn } from '@/lib/utils';
import type { UseCase } from '@/shared/config/usecase.config';

/** Zone IDs for caret overlap detection */
const ZONE_ID_BUTTON = 'button';

/** Opacity when caret overlaps with button zone */
const OVERLAP_OPACITY = 0.2;
/** Default opacity (fully visible) */
const DEFAULT_OPACITY = 1;

export interface CommandInputProps {
  /** Current input value (optional for header-only mode) */
  value?: string;
  /** Callback when input changes (required if value is provided) */
  onChange?: (value: string) => void;
  /** Callback when submitting */
  onSubmit: () => void;
  /** Placeholder text */
  placeholder?: string;
  /** Loading state (shows spinner in button) */
  isLoading?: boolean;
  /** Disabled state (grays out entire component) */
  isDisabled?: boolean;
  /** Use case for model selection */
  useCase: UseCase;
  /** Callback when model changes */
  onModelChange?: (modelName: string) => void;
  /** Optional footer content (e.g., SmartOptionsBar) */
  footer?: React.ReactNode;
  /** Show overlay (e.g., during extraction) */
  showOverlay?: boolean;
  /** Overlay text */
  overlayText?: string;
  /** Auto-focus the input */
  autoFocus?: boolean;
  /** Whiteboard integration: suggested prompt */
  suggestedPrompt?: string;
  /** Whiteboard integration: step key for auto-fill tracking */
  stepKey?: string;
  /** Show whiteboard badge when using suggested prompt */
  showWhiteboardBadge?: boolean;
  /** Optional section title (e.g., "1. Story Beats") - shows when not collapsed */
  title?: string;
  /** Optional section subtitle (e.g., "Define key story moments") - shows when not collapsed */
  subtitle?: React.ReactNode;
  /** Collapse header to save space (title/subtitle hidden with animation) */
  isCollapsed?: boolean;
  /** Custom text for send button in header-only mode (e.g., "Zusammenfassung generieren") */
  sendButtonText?: React.ReactNode;
  /** Minimum height of textarea in pixels (default: 44) */
  minHeight?: number;
  /** Require non-empty input to enable submit button (default: true) */
  promptRequired?: boolean;
  /**
   * Floating badge content (top-right corner).
   * Becomes transparent when cursor overlaps its zone.
   * Example: <OverrideIndicatorBadge variant="gradient" />
   */
  floatingBadge?: React.ReactNode;
  /** Controls visibility of the floating badge (default: false) */
  showFloatingBadge?: boolean;
}

export function CommandInput({
  value,
  onChange,
  onSubmit,
  placeholder,
  isLoading = false,
  isDisabled = false,
  useCase,
  onModelChange,
  footer,
  showOverlay = false,
  overlayText,
  autoFocus = false,
  suggestedPrompt,
  stepKey,
  showWhiteboardBadge = false,
  title,
  subtitle,
  isCollapsed = false,
  sendButtonText,
  minHeight = 44,
  promptRequired = true,
  floatingBadge,
  showFloatingBadge = false,
}: CommandInputProps) {
  const { t } = useTranslation();

  // Refs for caret overlap detection
  const textareaRefHolder = useRef<RefObject<HTMLTextAreaElement | null> | null>(null);
  const buttonContainerRef = useRef<HTMLDivElement>(null);

  // State for element dimensions (measured dynamically)
  const [buttonDimensions, setButtonDimensions] = useState({ width: 160, height: 44 });

  // Callback to receive textarea ref from ChatInput
  const handleTextareaRef = useCallback((ref: RefObject<HTMLTextAreaElement | null>) => {
    textareaRefHolder.current = ref;
  }, []);

  // Measure button dimensions on mount and resize
  useEffect(() => {
    const measureElements = () => {
      if (buttonContainerRef.current) {
        const rect = buttonContainerRef.current.getBoundingClientRect();
        setButtonDimensions({ width: rect.width, height: rect.height });
      }
    };

    measureElements();

    // Re-measure on window resize
    window.addEventListener('resize', measureElements);
    return () => window.removeEventListener('resize', measureElements);
  }, []);

  // Build zone configurations for caret overlap detection
  // Buffers provide comfort margin for early transparency trigger
  const zoneWidthBuffer = 16; // ~2 chars early trigger from left
  const zoneHeightBuffer = 24; // early trigger from top (for multiline)

  const zones: CaretZoneConfig[] = [
    // Button zone (bottom-right) - always present
    {
      id: ZONE_ID_BUTTON,
      position: 'bottom-right',
      width: buttonDimensions.width + zoneWidthBuffer,
      height: buttonDimensions.height + zoneHeightBuffer,
      offsetX: 12, // right-3 in Tailwind = 0.75rem = 12px
      offsetY: 12, // bottom-3 in Tailwind = 0.75rem = 12px
    },
  ];

  // Use multi-zone caret overlap detection
  const { zones: zoneStates } = useCaretOverlap({
    textareaRef: textareaRefHolder.current || { current: null },
    value: value ?? '',
    zones,
  });

  // Calculate opacity based on caret position
  const buttonOpacity = zoneStates[ZONE_ID_BUTTON]?.isCaretInZone ? OVERLAP_OPACITY : DEFAULT_OPACITY;

  const handleSubmit = () => {
    // In header-only mode (value undefined), always allow submit if not loading/disabled
    // In input mode (value provided), check promptRequired setting
    if (typeof value !== 'undefined' && promptRequired && !value?.trim()) return;
    if (isLoading || isDisabled) return;
    onSubmit();
  };

  // Button is only colored when allowed
  // In header-only mode (value undefined), always allow
  // In input mode (value provided), check promptRequired setting
  const canSend =
    (typeof value === 'undefined' || !promptRequired || !!value?.trim()) &&
    !isLoading &&
    !isDisabled;

  // Show header only if title or subtitle is provided and not collapsed
  const showHeader = (title || subtitle) && !isCollapsed;

  return (
    <div
      className={cn(
        'command-input relative group rounded-2xl transition-all duration-500 w-full',
        'bg-surface dark:bg-panel border border-border/40',
        'shadow-sm dark:shadow-[0_4px_20px_-2px_rgba(0,0,0,0.5)]',
        'focus-within:border-primary/50 focus-within:ring-1 focus-within:ring-primary/20',
        (showOverlay || isDisabled) && 'opacity-60 pointer-events-none'
      )}
    >
      {/* Optional Header - Title & Subtitle with animation */}
      <div
        className={cn(
          'overflow-hidden transition-all duration-500',
          showHeader ? 'max-h-24 p-5 pb-2' : 'max-h-0 p-0'
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            {title && (
              <h3 className="text-base font-serif font-bold text-text-primary tracking-tight">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-text-secondary mt-1 font-light">
                {subtitle}
              </p>
            )}
          </div>
          {/* Floating Badge - top right of header (e.g., "From Whiteboard" indicator) */}
          {showFloatingBadge && floatingBadge && (
            <div className="flex-shrink-0">
              {floatingBadge}
            </div>
          )}
        </div>
      </div>

      {/* Main Input Area - show if value is provided */}
      {typeof value !== 'undefined' ? (
        <div className={cn('relative z-10', showHeader && 'px-5 pb-3')}>
          {/* Main Input Area */}
          <div>
            <ChatInput
              value={value}
              onChangeText={onChange || (() => {})}
              onSubmit={handleSubmit}
              placeholder={placeholder || t('common.typeMessage', 'Type your message...')}
              disabled={isLoading || isDisabled}
              loading={isLoading}
              autoFocus={autoFocus}
              variant="minimal"
              submitButtonPosition="none"
              promptRequired={promptRequired}
              submitOnEnter={true}
              autoExpand={true}
              minHeight={minHeight}
              maxHeight={160}
              // Whiteboard integration
              suggestedPrompt={suggestedPrompt}
              stepKey={stepKey}
              showWhiteboardBadge={showWhiteboardBadge}
              // Caret tracking for button transparency
              onTextareaRef={handleTextareaRef}
              // Remove inner focus ring to prevent double border (outer container handles it)
              className="focus:ring-0"
            />
          </div>

          {/* Combined Model Selector + Send Button - floating bottom right */}
          <div ref={buttonContainerRef} className="absolute bottom-3 right-3">
            <ModelSelectorSendButton
              useCase={useCase}
              onSend={handleSubmit}
              canSend={canSend}
              loading={isLoading}
              disabled={isDisabled}
              onModelChange={onModelChange}
              opacity={buttonOpacity}
            />
          </div>
        </div>
      ) : (
        /* Header-only Mode: Full-width button below header */
        <div className={cn('relative z-10', showHeader ? 'px-5 py-4' : 'px-2 py-2')}>
          <ModelSelectorSendButton
            useCase={useCase}
            onSend={handleSubmit}
            canSend={true}
            loading={isLoading}
            disabled={isDisabled}
            onModelChange={onModelChange}
            fullWidth={true}
            sendButtonText={sendButtonText}
          />
        </div>
      )}

      {/* Optional Footer Row (SmartOptionsBar, etc.) */}
      {footer && (
        <div className={cn('mt-1 relative z-10', showHeader ? 'px-5 pb-4' : 'px-3 pb-3')}>
          {footer}
        </div>
      )}

      {/* Overlay (e.g., extraction in progress) */}
      {showOverlay && (
        <div
          className={cn(
            'absolute inset-0 z-20 rounded-2xl bg-background/50 dark:bg-background/70',
            'flex items-center justify-center backdrop-blur-sm'
          )}
        >
          <div className="text-center text-text-primary">
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-primary" />
            <p className="font-bold text-[10px] tracking-widest uppercase">
              {overlayText || t('common.processing', 'Processing...')}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default CommandInput;
