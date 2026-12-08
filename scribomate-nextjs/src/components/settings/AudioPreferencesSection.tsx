'use client';

/**
 * AudioPreferencesSection
 *
 * Adventure-mode audio settings section for the /settings/preferences page.
 * Mirrors the controls in `AudioControlsPopover` (header in-game popover);
 * both share the same `useAudioPreferences` localStorage backing.
 *
 * Layout follows the surrounding sections (Privacy & Consent, Judy
 * Assistant): card with toggle rows + dividers, headline above.
 */

import { useTranslation } from 'react-i18next';
import { Music, Volume2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAudioPreferences } from '@/lib/hooks/adventure/useAudioPreferences';

interface AudioRowProps {
  title: string;
  description: string;
  Icon: React.ComponentType<{ className?: string }>;
  muted: boolean;
  volume: number;
  onMutedChange: (v: boolean) => void;
  onVolumeChange: (v: number) => void;
  disabled?: boolean;
}

function AudioRow({
  title,
  description,
  Icon,
  muted,
  volume,
  onMutedChange,
  onVolumeChange,
  disabled,
}: AudioRowProps) {
  const percent = Math.round((muted ? 0 : volume) * 100);
  return (
    <div className="flex items-center justify-between gap-6">
      <div className="flex-1">
        <h3 className="text-lg font-serif font-bold text-text-primary mb-1 flex items-center gap-2">
          <Icon className="w-4 h-4 text-violet-500" />
          {title}
        </h3>
        <p className="text-sm text-text-secondary font-light leading-relaxed mb-3">
          {description}
        </p>
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={percent}
            onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
            disabled={disabled || muted}
            className="flex-1 max-w-xs accent-violet-500 disabled:opacity-40 cursor-pointer"
          />
          <span className="w-12 text-right text-sm font-mono text-text-muted tabular-nums">
            {percent}%
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onMutedChange(!muted)}
        disabled={disabled}
        className={cn(
          'relative w-12 h-6 rounded-full transition-all duration-300 shrink-0',
          !muted
            ? 'bg-violet-600 shadow-lg shadow-violet-500/20'
            : 'bg-highlight border border-border',
          disabled && 'opacity-50 cursor-not-allowed',
        )}
        aria-label={muted ? 'Unmute' : 'Mute'}
        aria-pressed={!muted}
      >
        <span
          className={cn(
            'absolute top-1 left-1 w-4 h-4 rounded-full transition-all duration-300 shadow-sm',
            !muted ? 'translate-x-6 bg-white' : 'bg-text-muted',
          )}
        />
      </button>
    </div>
  );
}

export function AudioPreferencesSection() {
  const { t } = useTranslation();
  const {
    prefs,
    hydrated,
    setMusicMuted,
    setMusicVolume,
    setSfxMuted,
    setSfxVolume,
  } = useAudioPreferences();

  return (
    <div className="mb-12">
      <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6 flex items-center gap-3">
        <Volume2 className="w-4 h-4" />
        {t('settings.preferences.audio', 'Audio')}
      </h2>
      <div className="bg-panel p-8 rounded-3xl border border-border/40 space-y-8 shadow-2xl">
        <AudioRow
          title={t('settings.preferences.audio.music', 'Adventure-Musik')}
          description={t(
            'settings.preferences.audio.musicDesc',
            'Hintergrundmusik in Adventure-Spielen. Wird beim Spielen automatisch eingeblendet.',
          )}
          Icon={Music}
          muted={prefs.musicMuted}
          volume={prefs.musicVolume}
          onMutedChange={setMusicMuted}
          onVolumeChange={setMusicVolume}
          disabled={!hydrated}
        />
        <div className="h-px bg-border/40 w-full" />
        <AudioRow
          title={t('settings.preferences.audio.sfx', 'Soundeffekte')}
          description={t(
            'settings.preferences.audio.sfxDesc',
            'Würfelwürfe, Item-Aufnahmen, Treffer und Mini-Game-Feedback im Adventure.',
          )}
          Icon={Volume2}
          muted={prefs.sfxMuted}
          volume={prefs.sfxVolume}
          onMutedChange={setSfxMuted}
          onVolumeChange={setSfxVolume}
          disabled={!hydrated}
        />
      </div>
    </div>
  );
}
