'use client';

/**
 * TTSVoiceSelectorButton
 * Compact button to open the TTS voice selector dialog
 * Shows current voice name and opens selector on click
 */

import React, { useState } from 'react';
import { Volume2, ChevronDown } from 'lucide-react';
import { useTTSSelection } from '@/lib/contexts/TTSSelectionContext';
import { resolveVoiceDisplayName } from '@/lib/voice/adminProviderVoices';
import { TTSVoiceSelectorV2 } from './TTSVoiceSelectorV2';
import { cn } from '@/lib/utils';

interface TTSVoiceSelectorButtonProps {
  language: 'de' | 'en';
  className?: string;
}

export const TTSVoiceSelectorButton: React.FC<TTSVoiceSelectorButtonProps> = ({
  language,
  className,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const { getSelectedVoiceInfo, selectedVoice: selectedVoiceId, isLoading } = useTTSSelection();

  const selectedVoice = getSelectedVoiceInfo();
  // Admin-provider voices (Cartesia/ElevenLabs) aren't in cfg_models capabilities,
  // so the lookup misses — resolve the raw id to its catalog name before the
  // 'Nova' placeholder so the button never shows an opaque UUID.
  const voiceName = selectedVoice?.name || resolveVoiceDisplayName(selectedVoiceId) || 'Nova';

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        disabled={isLoading}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold',
          'min-w-[100px]',
          // CTA colors (Mint)
          'bg-cta text-cta-foreground',
          'hover:bg-cta/90 transition-colors',
          'shadow-sm',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          className
        )}
      >
        <Volume2 className="w-3.5 h-3.5" />
        <span>{voiceName}</span>
        <ChevronDown className="w-3 h-3 opacity-70" />
      </button>

      <TTSVoiceSelectorV2
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        bookLanguage={language}
      />
    </>
  );
};

export default TTSVoiceSelectorButton;
