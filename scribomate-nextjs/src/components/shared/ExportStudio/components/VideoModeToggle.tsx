/**
 * VideoModeToggle Component
 *
 * Toggle between Ken Burns (zoom/pan animation) and AI Video modes.
 *
 * @since TTV Integration v1.0
 */

'use client';

import { useTranslation } from 'react-i18next';
import { Film, Sparkles } from 'lucide-react';

export type VideoMode = 'kenburns' | 'ai-video';

interface VideoModeToggleProps {
  mode: VideoMode;
  onChange: (mode: VideoMode) => void;
  disabled?: boolean;
}

export function VideoModeToggle({ mode, onChange, disabled = false }: VideoModeToggleProps) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-text-secondary">
        {t('export.videoMode', 'Video Mode')}:
      </span>
      <div className="flex rounded-lg border border-border overflow-hidden">
        <button
          onClick={() => onChange('kenburns')}
          disabled={disabled}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-sm transition-colors ${
            mode === 'kenburns'
              ? 'bg-violet-500 text-white'
              : 'bg-panel text-text-secondary hover:bg-highlight-hover'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <Film className="h-3.5 w-3.5" />
          {t('export.kenBurns', 'Ken Burns')}
        </button>
        <button
          onClick={() => onChange('ai-video')}
          disabled={disabled}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-sm transition-colors ${
            mode === 'ai-video'
              ? 'bg-violet-500 text-white'
              : 'bg-panel text-text-secondary hover:bg-highlight-hover'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t('export.aiVideo', 'AI Video')}
        </button>
      </div>
    </div>
  );
}
