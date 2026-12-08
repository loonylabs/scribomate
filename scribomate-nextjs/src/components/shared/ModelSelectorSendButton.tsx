'use client';

/**
 * ModelSelectorSendButton
 * Combined model selector and send button: [🤖 model-name ▼ | ➤]
 *
 * Left section opens the tier-based ModelSelectorSimple. Right section
 * sends. The legacy advanced selector has been removed (see 20260509
 * cfg_models tier refactor).
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, ChevronDown, Send, Loader2 } from 'lucide-react';
import { ModelSelectorSimple } from './ModelSelector/ModelSelectorSimple';
import { useModelSelection, UseCase } from '@/lib/contexts/ModelSelectionContext';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';

interface ModelSelectorSendButtonProps {
  useCase: UseCase;
  onModelChange?: (modelName: string) => void;
  onSend: () => void;
  /** Whether the send action is possible (has text) */
  canSend: boolean;
  /** Loading state for send action */
  loading?: boolean;
  /** Disabled state */
  disabled?: boolean;
  /** Make button full width */
  fullWidth?: boolean;
  /** Custom text for send button (e.g., "Zusammenfassung generieren") */
  sendButtonText?: React.ReactNode;
  /** Opacity level (0-1) for transparency when caret overlaps. Default: 1 */
  opacity?: number;
}

/**
 * Combined Model Selector + Send Button
 */
export const ModelSelectorSendButton: React.FC<ModelSelectorSendButtonProps> = ({
  useCase,
  onModelChange,
  onSend,
  canSend,
  loading = false,
  disabled = false,
  fullWidth = false,
  sendButtonText,
  opacity = 1,
}) => {
  const { t } = useTranslation();
  const { isAdmin } = useUserRole();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { getSelectedModel, getModelInfo, setSelectedModel } = useModelSelection();

  const selectedModel = getSelectedModel(useCase);
  const selectedModelInfo = selectedModel ? getModelInfo(selectedModel) : null;

  const handleSelectModel = (modelName: string) => {
    setSelectedModel(useCase, modelName);
    onModelChange?.(modelName);
  };

  const handleOpenModal = () => {
    if (disabled) return;
    setIsModalOpen(true);
  };

  const handleSend = () => {
    if (canSend && !loading && !disabled) {
      onSend();
    }
  };

  // Display name: shortName → displayName → modelFamily → modelName fallback
  const displayName =
    selectedModelInfo?.display?.shortName ??
    selectedModelInfo?.display?.displayName ??
    selectedModelInfo?.display?.modelFamily ??
    selectedModel?.split('-').slice(0, 2).join('-') ??
    'Model';

  const isSendDisabled = !canSend || loading || disabled;

  // Send button — shared between the admin (selector + send) and the
  // non-admin (send-only) layouts.
  const sendButton = (
    <button
      onClick={handleSend}
      disabled={isSendDisabled}
      data-tour="generate-button"
      className={cn(
        'flex items-center justify-center gap-3',
        fullWidth && sendButtonText ? 'flex-1 px-6 py-4' : 'px-4 py-2.5',
        'transition-all duration-500',
        isSendDisabled
          ? 'text-text-muted bg-highlight cursor-not-allowed opacity-40'
          : 'text-white bg-violet-600 hover:bg-violet-700 shadow-xl hover:shadow-violet-500/20 active:scale-95'
      )}
      aria-label={sendButtonText ? String(sendButtonText) : t('common.send', 'Send')}
    >
      {loading ? (
        <Loader2 className={fullWidth && sendButtonText ? "w-5 h-5" : "w-4 h-4"} strokeWidth={2.5} style={{ animation: 'spin 1s linear infinite' }} />
      ) : (
        <Send className={fullWidth && sendButtonText ? "w-5 h-5" : "w-4 h-4"} strokeWidth={2} />
      )}
      {sendButtonText && <span className="text-[10px] font-bold tracking-[0.2em] uppercase">{sendButtonText}</span>}
    </button>
  );

  // Non-admin: model selection is locked to the use-case defaults (resolved
  // server-side via the central UseCase config). Render a bare send button —
  // no model selector, no temperature/reasoning controls, no modal.
  if (!isAdmin) {
    return (
      <div
        className={cn(
          fullWidth ? 'flex' : 'inline-flex',
          'items-stretch rounded-2xl overflow-hidden',
          'transition-opacity duration-200',
          disabled && 'opacity-50'
        )}
        style={{ opacity: disabled ? undefined : opacity }}
      >
        {sendButton}
      </div>
    );
  }

  return (
    <>
      <div
        className={cn(
          fullWidth ? 'flex' : 'inline-flex',
          'items-stretch rounded-2xl overflow-hidden',
          'border border-border/40',
          'bg-panel/80 shadow-sm backdrop-blur-sm',
          'transition-opacity duration-200',
          disabled && 'opacity-50'
        )}
        style={{ opacity: disabled ? undefined : opacity }}
      >
        {/* Model Selector Section */}
        <RichTooltip content={t('modelSelector.changeHint', 'Click to change AI model')} size="compact">
          <button
            onClick={handleOpenModal}
            disabled={disabled}
            data-tour="model-selector"
            data-testid="model-selector-button"
            className={cn(
              'flex items-center gap-2 px-4 py-2.5',
              'text-text-secondary hover:text-text-primary',
              'hover:bg-highlight',
              'transition-colors',
              disabled && 'cursor-not-allowed'
            )}
          >
            <Bot className="w-4 h-4 text-violet-500" strokeWidth={1.5} />
            <span className="text-[10px] font-bold tracking-widest uppercase whitespace-nowrap max-w-[100px] truncate">
              {displayName}
            </span>
            <ChevronDown className="w-3 h-3 text-text-muted" />
          </button>
        </RichTooltip>

        {/* Divider */}
        <div className="w-px bg-border/40" />

        {/* Send Button Section */}
        {sendButton}
      </div>

      <ModelSelectorSimple
        isOpen={isModalOpen}
        useCase={useCase}
        onClose={() => setIsModalOpen(false)}
        onSelect={handleSelectModel}
      />
    </>
  );
};

export default ModelSelectorSendButton;
