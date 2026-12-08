'use client';

/**
 * Multi-Voice V2 — Voice preview button.
 *
 * Self-contained play/pause button using `useVoicePreview()`. No prop-drilling.
 * Safe to use inline in any voice/style picker component.
 */

import { Pause, Play, Loader2 } from 'lucide-react';
import { useVoicePreview } from '@/lib/voice/useVoicePreview';
import { cn } from '@/lib/utils/cn';

type Size = 'sm' | 'md' | 'lg';

interface Props {
  /** Key of the preview sample in the `tts-voice-previews` bucket (without .mp3). */
  previewKey: string;
  size?: Size;
  className?: string;
  'aria-label'?: string;
}

const sizeClasses: Record<Size, { btn: string; icon: string }> = {
  sm: { btn: 'h-7 w-7', icon: 'h-3.5 w-3.5' },
  md: { btn: 'h-8 w-8', icon: 'h-4 w-4' },
  lg: { btn: 'h-10 w-10', icon: 'h-5 w-5' },
};

export function VoicePreviewButton({
  previewKey,
  size = 'sm',
  className,
  'aria-label': ariaLabel,
}: Props) {
  const { playingKey, loadingKey, play, stop } = useVoicePreview();
  const isPlaying = playingKey === previewKey;
  const isLoading = loadingKey === previewKey;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isPlaying) {
      stop();
    } else {
      void play(previewKey);
    }
  };

  const { btn, icon } = sizeClasses[size];
  const label = ariaLabel ?? (isPlaying ? 'Stop preview' : 'Play preview');

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      disabled={isLoading}
      className={cn(
        'inline-flex items-center justify-center rounded-full border border-border bg-panel',
        'text-text-primary hover:bg-highlight-hover hover:border-accent-violet',
        'transition-colors disabled:opacity-60 disabled:cursor-wait',
        btn,
        className,
      )}
    >
      {isLoading ? (
        <Loader2 className={cn(icon, 'animate-spin')} />
      ) : isPlaying ? (
        <Pause className={icon} />
      ) : (
        <Play className={cn(icon, 'translate-x-[1px]')} />
      )}
    </button>
  );
}
