'use client';

/**
 * AudioControlsPopover
 *
 * Header-popover for adventure-mode in-game audio control. Two rows:
 *   - Music: mute toggle + volume slider
 *   - SFX:   mute toggle + volume slider
 *
 * Shares the same `useAudioPreferences` localStorage backing as the
 * `AudioPreferencesSection` on /settings/preferences — both UIs stay in sync
 * via the `storage` event when used from two open tabs.
 *
 * Implementation note: no Radix dep — outside-click closes via a global
 * `mousedown` listener while open. Keeps the bundle small and the markup
 * obvious.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Music, Music2, Volume2, VolumeX } from 'lucide-react';
import { useAudioPreferences } from '@/lib/hooks/adventure/useAudioPreferences';

interface SliderRowProps {
  labelKey: string;
  defaultLabel: string;
  Icon: React.ComponentType<{ className?: string }>;
  IconMuted: React.ComponentType<{ className?: string }>;
  muted: boolean;
  volume: number;
  onMutedChange: (v: boolean) => void;
  onVolumeChange: (v: number) => void;
}

function SliderRow({
  labelKey,
  defaultLabel,
  Icon,
  IconMuted,
  muted,
  volume,
  onMutedChange,
  onVolumeChange,
}: SliderRowProps) {
  const { t } = useTranslation();
  const Display = muted ? IconMuted : Icon;
  const percent = Math.round((muted ? 0 : volume) * 100);
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => onMutedChange(!muted)}
        className={`flex-shrink-0 rounded p-1.5 transition-colors ${
          muted
            ? 'text-text-muted hover:bg-highlight-hover'
            : 'text-violet-500 bg-violet-500/10 hover:bg-violet-500/20'
        }`}
        aria-label={t(labelKey, defaultLabel)}
        title={t(labelKey, defaultLabel)}
      >
        <Display className="h-4 w-4" />
      </button>
      <div className="flex-1 flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={percent}
          onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
          disabled={muted}
          className="flex-1 accent-violet-500 disabled:opacity-40 cursor-pointer"
          aria-label={t(labelKey, defaultLabel)}
        />
        <span className="w-10 text-right text-xs font-mono text-text-muted tabular-nums">
          {percent}%
        </span>
      </div>
    </div>
  );
}

export function AudioControlsPopover() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const {
    prefs,
    setMusicMuted,
    setMusicVolume,
    setSfxMuted,
    setSfxVolume,
  } = useAudioPreferences();

  // Master state used for the trigger icon — anything-muted shows the
  // muted variant, otherwise the active variant.
  const allMuted = prefs.musicMuted && prefs.sfxMuted;

  // Close on outside click + on Escape.
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!containerRef.current) return;
      if (containerRef.current.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = useCallback(() => setOpen((v) => !v), []);

  return (
    <div ref={containerRef} className="relative flex-shrink-0">
      <button
        type="button"
        onClick={toggle}
        className={`rounded p-1.5 transition-colors ${
          allMuted
            ? 'text-text-muted hover:bg-highlight-hover'
            : 'text-text-muted hover:bg-highlight-hover'
        }`}
        aria-label={t('adventure.game.audio_controls', 'Audio-Einstellungen')}
        aria-expanded={open}
        aria-haspopup="true"
      >
        {allMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t('adventure.game.audio_controls', 'Audio-Einstellungen')}
          className="absolute right-0 top-full mt-2 w-72 rounded-lg border border-border bg-panel shadow-xl p-3 space-y-3 z-50"
        >
          <SliderRow
            labelKey="adventure.game.audio.music"
            defaultLabel="Musik"
            Icon={Music}
            IconMuted={Music2}
            muted={prefs.musicMuted}
            volume={prefs.musicVolume}
            onMutedChange={setMusicMuted}
            onVolumeChange={setMusicVolume}
          />
          <div className="h-px bg-border" />
          <SliderRow
            labelKey="adventure.game.audio.sfx"
            defaultLabel="Soundeffekte"
            Icon={Volume2}
            IconMuted={VolumeX}
            muted={prefs.sfxMuted}
            volume={prefs.sfxVolume}
            onMutedChange={setSfxMuted}
            onVolumeChange={setSfxVolume}
          />
        </div>
      )}
    </div>
  );
}
