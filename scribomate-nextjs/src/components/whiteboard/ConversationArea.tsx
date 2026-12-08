/**
 * ConversationArea Component
 *
 * Main conversation area for the whiteboard.
 * Includes:
 * - Input card with ChatInput and SmartOptionsBar
 * - Message history with auto-scroll
 * - Loading states
 */

'use client';

import React, { useRef, useEffect, useState, useCallback, RefObject } from 'react';
import { MessageCircle, Loader2, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ChatInput } from '@/components/shared/ChatInput';
import { ModelSelectorSendButton } from '@/components/shared/ModelSelectorSendButton';
import { SmartOptionsBar } from './SmartOptionsBar';
import { MessageBubble } from './MessageBubble';
import type { ConversationMessage } from '@/shared/types/whiteboard.types';
import { cn } from '@/lib/utils';
import { useJudyOptional } from '@/lib/contexts/JudyContext';
import { judyEventBus } from '@/lib/judy/judyEventBus';
import { useCaretOverlap } from '@/lib/hooks/useCaretOverlap';
import { HeadroomWrapper, HeadroomHandle } from '@/components/layout/HeadroomWrapper';

/** Opacity when caret overlaps with button zone */
const OVERLAP_OPACITY = 0.2;
/** Default opacity (fully visible) */
const DEFAULT_OPACITY = 1;

interface ConversationAreaProps {
  // Messages
  conversationHistory: ConversationMessage[];
  isLoading: boolean;
  isGeneratingNextMessage?: boolean;

  // Input
  onSendMessage: (text: string) => void;
  onGenerateNextMessage?: () => void;
  onEditMessage?: (index: number, newContent: string) => void;

  // Smart options
  smartOptions: string[];
  showTopicSwitch: boolean;
  onSmartOptionClick: (option: string, index: number) => void;

  // Extraction overlay
  isExtracting?: boolean;
}

export function ConversationArea({
  conversationHistory,
  isLoading,
  isGeneratingNextMessage = false,
  onSendMessage,
  onGenerateNextMessage,
  onEditMessage,
  smartOptions,
  showTopicSwitch,
  onSmartOptionClick,
  isExtracting = false,
}: ConversationAreaProps) {
  const { t } = useTranslation();
  const judy = useJudyOptional();

  // Show "Next Message" button when last message is from assistant and idle
  const lastMessage = conversationHistory[conversationHistory.length - 1];
  const showNextMessageButton =
    !!onGenerateNextMessage &&
    conversationHistory.length > 0 &&
    !isLoading &&
    !isGeneratingNextMessage &&
    !isExtracting;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const prevHistoryLengthRef = useRef(conversationHistory.length);
  const headroomRef = useRef<HeadroomHandle>(null);
  const [inputText, setInputText] = useState('');
  const [isFadedOptions, setIsFadedOptions] = useState(false);

  // Refs for caret overlap detection (button transparency)
  const textareaRefHolder = useRef<RefObject<HTMLTextAreaElement | null> | null>(null);
  const buttonContainerRef = useRef<HTMLDivElement>(null);

  // State for button dimensions (measured dynamically)
  const [buttonDimensions, setButtonDimensions] = useState({ width: 160, height: 44 });

  // Callback to receive textarea ref from ChatInput
  const handleTextareaRef = useCallback((ref: RefObject<HTMLTextAreaElement | null>) => {
    textareaRefHolder.current = ref;
  }, []);

  // Auto-scroll when new message arrives
  useEffect(() => {
    if (conversationHistory.length > prevHistoryLengthRef.current && scrollContainerRef.current) {
      requestAnimationFrame(() => {
        setTimeout(() => {
          scrollContainerRef.current?.scrollTo({
            top: scrollContainerRef.current.scrollHeight,
            behavior: 'smooth',
          });
        }, 150);
      });
    }
    prevHistoryLengthRef.current = conversationHistory.length;
  }, [conversationHistory.length]);

  // Fade smart options when typing + emit tour events
  // Whiteboard tour step-sync (see tourDefinitions.ts → whiteboardFirstVisit):
  //   - input-has-content fires once the draft has at least 10 chars → step 3 (send)
  // The `input-focused` event is emitted from the textarea onFocus handler below.
  const hasEmittedInputHasContentRef = useRef(false);
  useEffect(() => {
    setIsFadedOptions(inputText.length > 0);
    if (!hasEmittedInputHasContentRef.current && inputText.trim().length >= 10) {
      hasEmittedInputHasContentRef.current = true;
      judyEventBus.emitTourAction('tour:whiteboard:step:input-has-content');
    }
  }, [inputText]);

  // input-focused → step 2 (quick actions). Only fires once per page lifetime.
  const hasEmittedInputFocusedRef = useRef(false);
  const handleInputFocus = useCallback(() => {
    if (hasEmittedInputFocusedRef.current) return;
    hasEmittedInputFocusedRef.current = true;
    judyEventBus.emitTourAction('tour:whiteboard:step:input-focused');
  }, []);

  // Measure button dimensions on mount and resize
  useEffect(() => {
    const measureButton = () => {
      if (buttonContainerRef.current) {
        const rect = buttonContainerRef.current.getBoundingClientRect();
        setButtonDimensions({ width: rect.width, height: rect.height });
      }
    };

    measureButton();

    // Re-measure on window resize
    window.addEventListener('resize', measureButton);
    return () => window.removeEventListener('resize', measureButton);
  }, []);

  // Use caret overlap detection for button transparency
  // Buffers account for: textarea padding (12px), container padding (8px each side),
  // and comfort margin for early transparency trigger before cursor visually overlaps
  const zoneWidthBuffer = 24; // ~3 chars early trigger from left
  const zoneHeightBuffer = 32; // early trigger from top
  const { zones } = useCaretOverlap({
    textareaRef: textareaRefHolder.current || { current: null },
    value: inputText,
    zones: [
      {
        id: 'button',
        position: 'bottom-right',
        width: buttonDimensions.width + zoneWidthBuffer,
        height: buttonDimensions.height + zoneHeightBuffer,
        offsetX: 12, // right-3 in Tailwind = 0.75rem = 12px
        offsetY: 12, // bottom-3 in Tailwind = 0.75rem = 12px
      },
    ],
  });

  // Calculate button opacity based on caret position
  const buttonOpacity = zones.button?.isCaretInZone ? OVERLAP_OPACITY : DEFAULT_OPACITY;

  const handleSubmit = () => {
    // If input is empty and user clicked submit, trigger Judy error rule
    if (!inputText.trim()) {
      judy?.checkRules({
        feature: 'whiteboard',
        currentInput: '',
        trigger: 'error',
      });
      return;
    }
    if (isLoading) return;
    onSendMessage(inputText.trim());
    setInputText('');

    // Keep headroom input visible after sending (don't hide during auto-scroll)
    headroomRef.current?.show();

    // Emit tour event for step-sync Whiteboard tour (step 3 → step 4)
    setTimeout(() => {
      judyEventBus.emitTourAction('tour:whiteboard:step:message-sent');
    }, 0);
  };

  return (
    <div
      ref={scrollContainerRef}
      className="flex-1 h-full overflow-y-auto"
    >
      {/* Input Section - Headroom: sticky, hides on scroll-down, reappears on scroll-up */}
      <HeadroomWrapper
        ref={headroomRef}
        scrollRef={scrollContainerRef}
        className="p-4 pb-0"
        options={{ hideThreshold: 150, showThreshold: 5 }}
      >
        {/* The Command Input Shell */}
        <div
          data-tour="whiteboard-input"
          className={cn(
            'command-input relative group p-2 rounded-xl transition-all duration-300',
            'bg-surface border-2 border-border',
            'shadow-md dark:shadow-[0_4px_20px_-2px_rgba(0,0,0,0.5)]',
            'focus-within:border-primary/50 focus-within:ring-1 focus-within:ring-primary/20',
            isExtracting && 'opacity-60 pointer-events-none'
          )}
        >
          {/* Main Input Area with Combined Button */}
          <div className="relative z-10">
            {/* Textarea - full width, button floats over it */}
            <ChatInput
              value={inputText}
              onChangeText={setInputText}
              onSubmit={handleSubmit}
              onFocus={handleInputFocus}
              placeholder={t('whiteboard.conversation.placeholder', 'Type your message...')}
              disabled={isLoading || isExtracting}
              loading={isLoading}
              autoFocus
              variant="minimal"
              submitButtonPosition="none"
              // Caret tracking for button transparency
              onTextareaRef={handleTextareaRef}
              // Remove inner focus ring (outer container handles it)
              className="focus:ring-0"
            />

            {/* Combined Model Selector + Send - floating bottom right */}
            <div
              ref={buttonContainerRef}
              data-tour="whiteboard-send"
              className="absolute bottom-3 right-3"
            >
              <ModelSelectorSendButton
                useCase="whiteboard-chat"
                onSend={handleSubmit}
                canSend={!!inputText.trim() && !isLoading && !isExtracting}
                loading={isLoading}
                disabled={isExtracting}
                opacity={buttonOpacity}
              />
            </div>
          </div>

          {/* Input Footer Row - Smart Options only */}
          <div
            data-tour="whiteboard-quick-actions"
            className="mt-1 px-1 pb-1 relative z-10"
          >
            <SmartOptionsBar
              options={smartOptions}
              onOptionClick={onSmartOptionClick}
              showTopicSwitch={showTopicSwitch}
              isFaded={isFadedOptions}
              disabled={isLoading || isExtracting}
            />
          </div>

          {/* Extraction Overlay */}
          {isExtracting && (
            <div
              className={cn(
                'absolute inset-0 z-20 rounded-xl bg-background/60',
                'flex items-center justify-center backdrop-blur-sm'
              )}
            >
              <div className="text-center text-text-primary">
                <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-primary" />
                <p className="font-medium text-sm">
                  {t('whiteboard.extracting', 'Extracting ideas...')}
                </p>
              </div>
            </div>
          )}
        </div>
      </HeadroomWrapper>

      {/* Message History - flows in same scroll container */}
      <div className="px-4 pb-4">
        {/* Section Header */}
        {conversationHistory.length > 0 && (
          <div className="flex items-center gap-2 py-3">
            <MessageCircle size={18} className="text-violet-500" />
            <span className="text-sm font-semibold text-text-primary">
              {t('whiteboard.conversation.historyTitle', 'Unterhaltung')}
            </span>
          </div>
        )}

        <div className="space-y-4">
        {conversationHistory.length === 0 ? (
          <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
            <MessageCircle className="w-16 h-16 text-text-muted mb-4" />
            <p className="text-text-muted">
              {t(
                'whiteboard.conversation.empty',
                'Start the conversation by typing a message or selecting an option above.'
              )}
            </p>
          </div>
        ) : (
          <>
            {conversationHistory.map((message, index) => (
              <MessageBubble
                key={`${message.timestamp}-${index}`}
                message={message}
                onEdit={onEditMessage ? (newContent) => onEditMessage(index, newContent) : undefined}
              />
            ))}

            {/* Loading indicator */}
            {(isLoading || isGeneratingNextMessage) && (
              <div className="flex items-center gap-2 text-text-muted">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">
                  {isGeneratingNextMessage
                    ? t('whiteboard.generatingNextMessage', 'Nächste Nachricht wird generiert...')
                    : t('whiteboard.thinking', 'Thinking...')}
                </span>
              </div>
            )}

            {/* Next Message Button */}
            {showNextMessageButton && (
              <div className="flex justify-center pt-2">
                <button
                  onClick={onGenerateNextMessage}
                  className={cn(
                    'flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all',
                    'bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300',
                    'border border-violet-200 dark:border-violet-800/50',
                    'hover:bg-violet-200 dark:hover:bg-violet-800/50 hover:scale-[1.02]',
                    'shadow-sm'
                  )}
                >
                  <Sparkles size={14} />
                  {t('whiteboard.nextMessage.button', 'Nächste Nachricht')}
                </button>
              </div>
            )}
          </>
        )}
        </div>
      </div>
    </div>
  );
}

export default ConversationArea;
