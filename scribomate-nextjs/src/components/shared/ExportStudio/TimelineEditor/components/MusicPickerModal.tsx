/**
 * MusicPickerModal Component
 *
 * Modal for selecting background music to add to the timeline.
 * Features:
 * - Category filter dropdown
 * - Grid gallery of music items (quadratic cards)
 * - Audio preview playback
 * - Duration, name, category icon display
 *
 * Data source: GET /api/audio-assets?type=music (DB-backed via sys_jobs_export)
 *
 * Analogous to SFXPickerModal but for background music.
 * @updated TTA Integration — switched from bucket-listing to DB-backed API
 */

'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { getGDriveToken } from '@/lib/hooks/useGDriveToken';
import { extractFileIdFromProxyUrl, fetchGDriveFileAsBlob } from '@/lib/storage/gdriveClient';
import { createPortal } from 'react-dom';
import { X, Play, Pause, Music } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { AudioAssetItem } from '@/app/api/audio-assets/route';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Re-export the item type as MusicFile for backward compatibility
 * with timeline clip creation (uses name, url, path, category, size, durationSeconds).
 *
 * Adds optional `gdriveFileId` so user-uploaded items can carry their GDrive
 * reference into the timeline clip (needed for waveform analysis and reload
 * persistence). Stock music from Supabase public buckets leave it undefined.
 */
export type MusicFile = AudioAssetItem & { gdriveFileId?: string };

const CATEGORY_ICONS: Record<string, string> = {
  cinematic: '🎬',
  ambient: '🌫️',
  upbeat: '🎸',
  classical: '🎻',
  electronic: '🎧',
  piano: '🎹',
  orchestral: '🎼',
  relaxing: '☁️',
  dramatic: '🎭',
  adventure: '⚔️',
};

interface MusicPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (music: MusicFile) => void;
}

function MusicItem({
  music,
  onSelect,
}: {
  music: MusicFile;
  onSelect: () => void;
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const formattedDuration = music.durationSeconds
    ? `${music.durationSeconds.toFixed(1)}s`
    : '—';

  const categoryIcon = CATEGORY_ICONS[music.category.toLowerCase()] || '🎵';

  const handlePlayPause = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (!audioRef.current) {
      let playUrl = music.url;
      const fileId = extractFileIdFromProxyUrl(music.url);
      if (fileId) {
        const token = await getGDriveToken();
        if (token) {
          try {
            const blob = await fetchGDriveFileAsBlob(fileId, token);
            playUrl = URL.createObjectURL(blob);
            blobUrlRef.current = playUrl;
          } catch { /* fall through to proxy URL */ }
        }
      }
      audioRef.current = new Audio(playUrl);
      audioRef.current.addEventListener('ended', () => setIsPlaying(false));
    }

    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.currentTime = 0;
      audioRef.current.play();
      setIsPlaying(true);
    }
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  return (
    <div
      onClick={onSelect}
      className="relative w-full aspect-square rounded-lg border border-border bg-surface hover:bg-highlight-hover hover:border-violet-500/50 transition-colors p-3 flex flex-col items-center justify-center gap-2 group cursor-pointer"
    >
      <div className="w-full h-12 bg-highlight rounded flex items-center justify-center">
        <Music className="w-6 h-6 text-text-muted" />
      </div>

      <button
        type="button"
        onClick={handlePlayPause}
        className="w-10 h-10 rounded-full bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center transition-colors"
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
      </button>

      <p className="text-sm font-medium text-text-secondary">{formattedDuration}</p>

      <p className="text-xs font-medium text-text-primary truncate w-full text-center group-hover:text-violet-600 dark:group-hover:text-violet-400">
        {music.name}
      </p>

      <p className="text-xs text-text-muted truncate w-full text-center">
        {categoryIcon} {music.category}
      </p>
    </div>
  );
}

export function MusicPickerModal({
  visible,
  onClose,
  onSelect,
}: MusicPickerModalProps) {
  const { t } = useTranslation();
  const [musicFiles, setMusicFiles] = useState<MusicFile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  useEffect(() => {
    if (!visible) return;

    const fetchMusic = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await apiFetch('/api/audio-assets?type=music');
        const data = await response.json();

        if (!data.success) {
          throw new Error(data.error || 'Failed to load music files');
        }

        setMusicFiles(data.data || []);
      } catch (err) {
        console.error('[MusicPickerModal] Failed to fetch music:', err);
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setIsLoading(false);
      }
    };

    fetchMusic();
  }, [visible]);

  const categories = useMemo(() => {
    const uniqueCategories = new Set(musicFiles.map((m) => m.category));
    return ['all', ...Array.from(uniqueCategories).sort()];
  }, [musicFiles]);

  const filteredMusic = useMemo(() => {
    if (selectedCategory === 'all') return musicFiles;
    return musicFiles.filter((m) => m.category === selectedCategory);
  }, [musicFiles, selectedCategory]);

  const handleSelect = (music: MusicFile) => {
    onSelect(music);
    onClose();
  };

  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  if (!visible) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('export.timelineEditor.musicPicker.title', 'Select Background Music')}
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10000] animate-in fade-in duration-200 p-4"
      onClick={onClose}
    >
      <div
        className="bg-panel border border-border rounded-lg shadow-2xl w-full max-w-4xl max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-lg font-semibold text-text-primary">
            {t('export.timelineEditor.musicPicker.title', 'Select Background Music')}
          </h2>
          <RichTooltip content={t('common.close', 'Close (Esc)')} size="compact">
            <button
              onClick={onClose}
              className="p-2 text-text-primary hover:bg-red-600 hover:text-white rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </RichTooltip>
        </div>

        <div className="px-6 py-3 border-b border-border flex-shrink-0">
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium text-text-secondary">
              {t('export.timelineEditor.musicPicker.category', 'Category:')}
            </span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-border bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'all'
                    ? t('export.timelineEditor.musicPicker.allCategories', 'All')
                    : cat.charAt(0).toUpperCase() + cat.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {isLoading && (
            <div className="flex items-center justify-center h-48 text-text-muted">
              {t('common.loading', 'Loading...')}
            </div>
          )}

          {error && (
            <div className="flex items-center justify-center h-48 text-red-500">
              {error}
            </div>
          )}

          {!isLoading && !error && filteredMusic.length === 0 && (
            <div className="flex items-center justify-center h-48 text-text-muted">
              {t('export.timelineEditor.musicPicker.noMusic', 'No background music available')}
            </div>
          )}

          {!isLoading && !error && filteredMusic.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {filteredMusic.map((music) => (
                <MusicItem key={music.id} music={music} onSelect={() => handleSelect(music)} />
              ))}
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-border flex justify-end gap-2 flex-shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.cancel', 'Cancel')}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
