/**
 * SFXPickerModal Component
 *
 * Modal for selecting sound effects to add to the timeline.
 * Features:
 * - Two tabs: "Library" (admin SFX) and "My Audio" (user uploads)
 * - Category filter dropdown (Library tab)
 * - Grid gallery of SFX items (quadratic cards)
 * - Audio preview playback
 * - Upload button for user audio (My Audio tab); delete via Settings Gallery
 * - Duration, name, category icon display
 *
 * Data sources:
 * - Library: GET /api/audio-assets?type=sfx (DB-backed via sys_jobs_export)
 * - My Audio: GET /api/media/audio (user uploads via sys_jobs_export)
 *
 * @since SFX Track Feature (Story 7)
 * @updated TTA Integration — switched from bucket-listing to DB-backed API
 * @updated User Audio Library — added "My Audio" tab with upload/delete
 */

'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { getGDriveToken } from '@/lib/hooks/useGDriveToken';
import { extractFileIdFromProxyUrl, fetchGDriveFileAsBlob } from '@/lib/storage/gdriveClient';
import { createPortal } from 'react-dom';
import { X, Play, Pause, Volume2, Upload, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { useUserAudio, type UserAudio } from '@/lib/hooks/media/useUserAudio';
import type { AudioAssetItem } from '@/app/api/audio-assets/route';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Re-export the item type as SFXFile for backward compatibility
 * with timeline clip creation (uses name, url, path, category, size, durationSeconds).
 *
 * Adds optional `gdriveFileId` so user-uploaded items can carry their GDrive
 * reference into the timeline clip (needed for waveform analysis and reload
 * persistence). Stock SFX from Supabase public buckets leave it undefined.
 */
export type SFXFile = AudioAssetItem & { gdriveFileId?: string };

const CATEGORY_ICONS: Record<string, string> = {
  impacts: '💥',
  transitions: '➡️',
  ambient: '🌫️',
  nature: '🌿',
  ui: '🔔',
  voice: '🗣️',
  foley: '🎬',
  'sci-fi': '🚀',
  horror: '👻',
  comedy: '😂',
};

type Tab = 'library' | 'my-audio';

interface SFXPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (sfx: SFXFile) => void;
  bookId?: string;
}

// =============================================================================
// SFX Item (Library)
// =============================================================================

function SFXItem({
  sfx,
  onSelect,
}: {
  sfx: SFXFile;
  onSelect: () => void;
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const formattedDuration = sfx.durationSeconds
    ? `${sfx.durationSeconds.toFixed(1)}s`
    : '—';

  const categoryIcon = CATEGORY_ICONS[sfx.category.toLowerCase()] || '🔊';

  const handlePlayPause = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (!audioRef.current) {
      let playUrl = sfx.url;
      const fileId = extractFileIdFromProxyUrl(sfx.url);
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
        <Volume2 className="w-6 h-6 text-text-muted" />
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
        {sfx.name}
      </p>

      <p className="text-xs text-text-muted truncate w-full text-center">
        {categoryIcon} {sfx.category}
      </p>
    </div>
  );
}

// =============================================================================
// User Audio Item (My Audio tab)
// =============================================================================

function UserAudioItem({
  audio,
  onSelect,
}: {
  audio: UserAudio;
  onSelect: () => void;
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const formattedDuration = `${audio.durationSeconds.toFixed(1)}s`;
  const scopeBadge = audio.scope === 'global'
    ? { label: 'Global', color: 'bg-violet-500/20 text-violet-400' }
    : { label: 'Book', color: 'bg-green-500/20 text-green-400' };

  const handlePlayPause = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (!audioRef.current) {
      let playUrl = audio.fileUrl;
      const fileId = extractFileIdFromProxyUrl(audio.fileUrl);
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
      {/* Scope badge (top-left) */}
      <div className={`absolute top-1.5 left-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded ${scopeBadge.color}`}>
        {scopeBadge.label}
      </div>

      <div className="w-full h-12 bg-highlight rounded flex items-center justify-center">
        <Volume2 className="w-6 h-6 text-text-muted" />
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
        {audio.name}
      </p>

      <p className="text-xs text-text-muted truncate w-full text-center uppercase">
        {audio.format}
      </p>
    </div>
  );
}

// =============================================================================
// Main Modal
// =============================================================================

export function SFXPickerModal({
  visible,
  onClose,
  onSelect,
  bookId,
}: SFXPickerModalProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<Tab>('library');
  const [sfxFiles, setSfxFiles] = useState<SFXFile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // User audio hook
  const {
    audioFiles: userAudioFiles,
    isLoading: userAudioLoading,
    error: userAudioError,
    uploadAudio,
    isUploading,
    refresh: refreshUserAudio,
  } = useUserAudio(bookId);

  // Fetch admin SFX when Library tab is visible
  useEffect(() => {
    if (!visible || activeTab !== 'library') return;

    const fetchSFX = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await apiFetch('/api/audio-assets?type=sfx');
        const data = await response.json();

        if (!data.success) {
          throw new Error(data.error || 'Failed to load SFX files');
        }

        setSfxFiles(data.data || []);
      } catch (err) {
        console.error('[SFXPickerModal] Failed to fetch SFX:', err);
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setIsLoading(false);
      }
    };

    fetchSFX();
  }, [visible, activeTab]);

  // Refresh user audio when switching to My Audio tab
  useEffect(() => {
    if (visible && activeTab === 'my-audio') {
      refreshUserAudio();
    }
  }, [visible, activeTab, refreshUserAudio]);

  const categories = useMemo(() => {
    const uniqueCategories = new Set(sfxFiles.map((sfx) => sfx.category));
    return ['all', ...Array.from(uniqueCategories).sort()];
  }, [sfxFiles]);

  const filteredSFX = useMemo(() => {
    if (selectedCategory === 'all') return sfxFiles;
    return sfxFiles.filter((sfx) => sfx.category === selectedCategory);
  }, [sfxFiles, selectedCategory]);

  const handleSelect = (sfx: SFXFile) => {
    onSelect(sfx);
    onClose();
  };

  /** Map UserAudio → SFXFile shape for the onSelect callback */
  const handleSelectUserAudio = (audio: UserAudio) => {
    const asSFX: SFXFile = {
      id: audio.id,
      type: 'sfx',
      name: audio.name,
      category: 'user',
      url: audio.fileUrl,
      path: '',
      size: audio.fileSizeBytes,
      durationSeconds: audio.durationSeconds,
      source: 'uploaded',
      gdriveFileId: audio.mediaRef?.kind === 'gdrive' ? audio.mediaRef.fileId : undefined,
    };
    onSelect(asSFX);
    onClose();
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      await uploadAudio(file, 'global');
    } catch {
      // Error is handled by the hook
    }

    // Reset file input so the same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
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
      aria-label={t('export.timelineEditor.sfxPicker.title', 'Select Sound Effect')}
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10000] animate-in fade-in duration-200 p-4"
      onClick={onClose}
    >
      <div
        className="bg-panel border border-border rounded-lg shadow-2xl w-full max-w-4xl max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-lg font-semibold text-text-primary">
            {t('export.timelineEditor.sfxPicker.title', 'Select Sound Effect')}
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

        {/* Tabs + Filter Bar */}
        <div className="px-6 py-3 border-b border-border flex-shrink-0 flex items-center gap-4">
          {/* Tabs */}
          <div className="flex gap-1 bg-surface rounded-lg p-0.5">
            <button
              onClick={() => setActiveTab('library')}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                activeTab === 'library'
                  ? 'bg-highlight-hover text-text-primary'
                  : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              Library
            </button>
            <button
              onClick={() => setActiveTab('my-audio')}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                activeTab === 'my-audio'
                  ? 'bg-highlight-hover text-text-primary'
                  : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              My Audio
              {userAudioFiles.length > 0 && (
                <span className="ml-1.5 text-xs bg-violet-500/20 text-violet-400 px-1.5 py-0.5 rounded-full">
                  {userAudioFiles.length}
                </span>
              )}
            </button>
          </div>

          {/* Category filter (Library tab only) */}
          {activeTab === 'library' && (
            <label className="flex items-center gap-2 ml-auto">
              <span className="text-sm font-medium text-text-secondary">
                {t('export.timelineEditor.sfxPicker.category', 'Category:')}
              </span>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-border bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'all'
                      ? t('export.timelineEditor.sfxPicker.allCategories', 'All')
                      : cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Upload button (My Audio tab only) */}
          {activeTab === 'my-audio' && (
            <div className="ml-auto">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/webm"
                className="hidden"
                onChange={handleFileChange}
              />
              <Button
                variant="cta"
                size="sm"
                onClick={handleUploadClick}
                disabled={isUploading}
              >
                {isUploading ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                ) : (
                  <Upload className="w-4 h-4 mr-1.5" />
                )}
                {isUploading ? 'Uploading...' : 'Upload Audio'}
              </Button>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* Library Tab */}
          {activeTab === 'library' && (
            <>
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

              {!isLoading && !error && filteredSFX.length === 0 && (
                <div className="flex items-center justify-center h-48 text-text-muted">
                  {t('export.timelineEditor.sfxPicker.noSFX', 'No sound effects available')}
                </div>
              )}

              {!isLoading && !error && filteredSFX.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {filteredSFX.map((sfx) => (
                    <SFXItem key={sfx.id} sfx={sfx} onSelect={() => handleSelect(sfx)} />
                  ))}
                </div>
              )}
            </>
          )}

          {/* My Audio Tab */}
          {activeTab === 'my-audio' && (
            <>
              {userAudioLoading && (
                <div className="flex items-center justify-center h-48 text-text-muted">
                  {t('common.loading', 'Loading...')}
                </div>
              )}

              {userAudioError && (
                <div className="flex items-center justify-center h-48 text-red-500">
                  {userAudioError}
                </div>
              )}

              {!userAudioLoading && !userAudioError && userAudioFiles.length === 0 && (
                <div className="flex flex-col items-center justify-center h-48 text-text-muted gap-3">
                  <Upload className="w-8 h-8" />
                  <p>No audio files uploaded yet</p>
                  <p className="text-xs">Upload MP3, WAV, OGG, or M4A files (max 20MB, 5 min)</p>
                </div>
              )}

              {!userAudioLoading && !userAudioError && userAudioFiles.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {userAudioFiles.map((audio) => (
                    <UserAudioItem
                      key={audio.id}
                      audio={audio}
                      onSelect={() => handleSelectUserAudio(audio)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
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
