'use client';

/**
 * TTSVoiceSelectorSendButton
 * Combined TTS voice selector and send button component
 * Layout: [🔊 voice-name ▼ | ➤ Generate]
 * - Left section: Opens TTS voice selector modal
 * - Right section: Triggers TTS generation
 *
 * Follows the same pattern as ModelSelectorSendButton for LLM models.
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2, ChevronDown, Send, Loader2, Settings2 } from 'lucide-react';
import { TTSVoiceSelectorV2 } from './TTSVoiceSelectorV2';
import { useTTSSelection } from '@/lib/contexts/TTSSelectionContext';
import { resolveVoiceDisplayName } from '@/lib/voice/adminProviderVoices';
import { cn } from '@/lib/utils';
import type { BookType } from '@/shared/config/book-types.config';
import { RichTooltip } from '@/components/shared/RichTooltip';

interface TTSVoiceSelectorSendButtonProps {
  /** Book language for filtering voices */
  language: 'de' | 'en';
  /** Callback when send/generate is clicked */
  onSend: () => void;
  /** Whether the send action is possible */
  canSend: boolean;
  /** Loading state for send action */
  loading?: boolean;
  /** Disabled state */
  disabled?: boolean;
  /** Make button full width */
  fullWidth?: boolean;
  /** Custom text for send button (e.g., "Generate") */
  sendButtonText?: React.ReactNode;
  /** Custom icon for send button (defaults to Send icon) */
  sendIcon?: React.ReactNode;
  /**
   * When provided, renders a Settings2 gear button between the voice picker
   * and the divider. Desktop: hidden, visible on container hover. Mobile:
   * always visible. Mirrors BookAudioDetail's narrator-style affordance.
   */
  onSettingsClick?: () => void;
  /** Tooltip for the settings gear button. */
  settingsTooltip?: string;
  /** Narrator style of the book: lets the picker preview the style that will be used. */
  narratorStyle?: { stylePrompt: string | null; bookType: BookType | null };
}

export const TTSVoiceSelectorSendButton: React.FC<TTSVoiceSelectorSendButtonProps> = ({
  language,
  onSend,
  canSend,
  loading = false,
  disabled = false,
  fullWidth = false,
  sendButtonText,
  sendIcon,
  onSettingsClick,
  settingsTooltip,
  narratorStyle,
}) => {
  const { t } = useTranslation();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { getSelectedVoiceInfo, selectedVoice: selectedVoiceId, isLoading: isVoiceLoading } = useTTSSelection();

  // Resolved voice info (catalog name + metadata). Falls back to the raw
  // selected voice ID when the lookup misses — e.g. cross-model selection,
  // legacy IDs, or while ttsModels are still loading. Showing a truncated
  // real voice ID ("PULCHERR…") is far more useful than the generic
  // "Stimme wählen" ("choose voice") placeholder, which used to appear whenever a voice ID
  // wasn't present in the active model's capabilities. Admin-provider voices
  // (Cartesia UUID, ElevenLabs hash) are not in cfg_models.capabilities.voices,
  // so getSelectedVoiceInfo() misses them — resolveVoiceDisplayName maps the
  // raw id back to its catalog name instead of surfacing an opaque UUID.
  const selectedVoiceInfo = getSelectedVoiceInfo();
  const voiceName =
    selectedVoiceInfo?.name || resolveVoiceDisplayName(selectedVoiceId) || t('tts.selectVoice', 'Select voice');

  const handleOpenModal = () => {
    if (disabled) return;
    setIsModalOpen(true);
  };

  const handleSend = () => {
    if (canSend && !loading && !disabled) {
      onSend();
    }
  };

  const isSendDisabled = !canSend || loading || disabled;

  return (
    <>
      <div
        className={cn(
          fullWidth ? 'flex' : 'inline-flex',
          'group/ttsbar',
          'items-stretch rounded-2xl overflow-hidden',
          'border border-border/40',
          'bg-panel shadow-sm backdrop-blur-sm',
          'transition-opacity duration-200',
          disabled && 'opacity-50'
        )}
      >
        {/* Voice Selector Section */}
        <RichTooltip
          content={
            <span>
              <span className="font-semibold">{voiceName}</span>
              <span className="text-text-muted"> · {t('tts.changeVoice', 'Click to change voice')}</span>
            </span>
          }
          size="compact"
        >
          <button
            onClick={handleOpenModal}
            disabled={disabled || isVoiceLoading}
            className={cn(
              'flex items-center gap-1.5 px-3 py-2',
              'text-text-secondary hover:text-text-primary',
              'hover:bg-highlight',
              'transition-colors',
              (disabled || isVoiceLoading) && 'cursor-not-allowed'
            )}
          >
          <Volume2 className="w-3.5 h-3.5 text-cta" strokeWidth={1.5} />
          <span className="text-[10px] font-bold tracking-wider uppercase whitespace-nowrap max-w-[120px] truncate">
            {voiceName}
          </span>
          <ChevronDown className="w-3 h-3 text-text-muted" />
          </button>
        </RichTooltip>

        {/* Settings Gear (optional) — Desktop: hidden, fades in on bar hover.
            Mobile: always visible (no hover affordance on touch). Sits between
            voice picker and send button, separated by its own slim divider. */}
        {onSettingsClick && (
          <>
            <RichTooltip content={settingsTooltip ?? t('tts.styleSettings', 'Erzählstil anpassen')} size="compact">
              <button
                type="button"
                onClick={onSettingsClick}
                disabled={disabled}
                className={cn(
                  'flex items-center justify-center px-2',
                  'text-text-muted hover:text-accent-violet hover:bg-highlight',
                  'transition-all',
                  'opacity-100 lg:opacity-0 lg:group-hover/ttsbar:opacity-100',
                  disabled && 'cursor-not-allowed'
                )}
                aria-label={settingsTooltip ?? t('tts.styleSettings', 'Erzählstil anpassen')}
              >
                <Settings2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </RichTooltip>
          </>
        )}

        {/* Divider */}
        <div className="w-px bg-border/40" />

        {/* Send Button Section */}
        <button
          onClick={handleSend}
          disabled={isSendDisabled}
          className={cn(
            'flex items-center justify-center gap-2',
            fullWidth && sendButtonText ? 'flex-1 px-4 py-2' : 'px-3 py-2',
            'transition-all duration-300',
            loading
              ? 'text-white bg-cta/70 cursor-wait'
              : isSendDisabled
                ? 'text-text-muted bg-highlight cursor-not-allowed opacity-40'
                : 'text-white bg-cta hover:bg-cta/90 active:scale-95'
          )}
          aria-label={sendButtonText ? String(sendButtonText) : t('export.generateAudio', 'Generate audio')}
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2.5} />
          ) : (
            sendIcon || <Send className="w-3.5 h-3.5" strokeWidth={2} />
          )}
          {sendButtonText && (
            <span className="text-[10px] font-bold tracking-[0.15em] uppercase">{sendButtonText}</span>
          )}
        </button>
      </div>

      {/* Voice Selector Modal */}
      <TTSVoiceSelectorV2
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        bookLanguage={language}
        narratorStyle={narratorStyle}
      />
    </>
  );
};

export default TTSVoiceSelectorSendButton;
