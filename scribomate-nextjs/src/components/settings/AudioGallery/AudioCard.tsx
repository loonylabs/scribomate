'use client';

/**
 * AudioCard Component
 *
 * Displays a single user-uploaded audio file with metadata,
 * playback preview, and delete functionality with timeline usage preview.
 *
 * Pattern: Mirrors VideoCard — same card layout, hover overlay, delete preview dialog.
 *
 * @since User Audio Library v1.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { getGDriveToken } from '@/lib/hooks/useGDriveToken';
import { extractFileIdFromProxyUrl, fetchGDriveFileAsBlob } from '@/lib/storage/gdriveClient';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  Download,
  Trash2,
  Volume2,
  Play,
  Pause,
  AlertTriangle,
  BookOpen,
  Loader2,
  X,
  Pencil,
  Check,
} from 'lucide-react';
import { IconButton } from '@/components/design-system/IconButton';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import type { GalleryAudio } from '@/lib/api/schemas/settings.schema';
import { cn } from '@/lib/utils';

export interface AudioCardProps {
  audio: GalleryAudio;
  onDeleted?: (audioId: string) => void;
  onRenamed?: (audioId: string, newName: string) => void;
  className?: string;
}

// =============================================================================
// Types
// =============================================================================

interface AudioUsage {
  bookId: string;
  bookTitle: string;
  clipIds: string[];
  clipCount: number;
}

interface DeletePreviewData {
  audio: { id: string; name: string; exportType: string };
  usages: AudioUsage[];
}

// =============================================================================
// Helpers
// =============================================================================

function formatFileSize(bytes: number | null): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(seconds: number | undefined): string {
  if (!seconds) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// =============================================================================
// Delete Preview Dialog
// =============================================================================

function DeletePreviewDialog({
  preview,
  isDeleting,
  onConfirm,
  onCancel,
}: {
  preview: DeletePreviewData;
  isDeleting: boolean;
  onConfirm: (removeFromTimelines: string[]) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [selectedBooks, setSelectedBooks] = useState<Set<string>>(
    new Set(preview.usages.map((u) => u.bookId)),
  );

  const toggleBook = (bookId: string) => {
    setSelectedBooks((prev) => {
      const next = new Set(prev);
      if (next.has(bookId)) next.delete(bookId);
      else next.add(bookId);
      return next;
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={isDeleting ? undefined : onCancel}
      />
      <div className="relative bg-panel border border-border rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 px-6 pt-6 pb-4">
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20">
            <AlertTriangle className="w-5 h-5 text-red-500" />
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-semibold text-text-primary">
              {t('settings.audio.deleteTitle', 'Delete Audio')}
            </h2>
            <p className="text-sm text-text-muted mt-0.5 truncate">{preview.audio.name}</p>
          </div>
          {!isDeleting && (
            <button onClick={onCancel} className="p-1 text-text-muted hover:text-text-primary">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Content */}
        <div className="px-6 pb-4 space-y-4 max-h-[60vh] overflow-y-auto">
          {/* What will be deleted */}
          <div>
            <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-2">
              {t('settings.audio.willDelete', 'Will be deleted')}
            </h3>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 text-sm">
                <Volume2 className="w-4 h-4 text-red-500 flex-shrink-0" />
                <span className="text-text-primary">
                  {t('settings.audio.deleteGDrive', 'Audio file from Google Drive')}
                </span>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 text-sm">
                <Trash2 className="w-4 h-4 text-red-500 flex-shrink-0" />
                <span className="text-text-primary">
                  {t('settings.audio.deleteRecord', 'Export record')}
                </span>
              </div>
            </div>
          </div>

          {/* Timeline usages */}
          {preview.usages.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-2">
                {t('settings.audio.usagesTitle', 'Timeline usages ({{count}})', {
                  count: preview.usages.length,
                })}
              </h3>
              <p className="text-xs text-text-muted mb-2">
                {t('settings.audio.usagesHint', 'Selected SFX clips will be removed from the timeline.')}
              </p>
              <div className="space-y-1.5">
                {preview.usages.map((usage) => (
                  <label
                    key={usage.bookId}
                    className={cn(
                      'flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer transition-colors',
                      selectedBooks.has(usage.bookId)
                        ? 'bg-amber-500/10 border border-amber-500/20'
                        : 'bg-highlight border border-transparent hover:bg-highlight-hover',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={selectedBooks.has(usage.bookId)}
                      onChange={() => toggleBook(usage.bookId)}
                      className="rounded border-border text-violet-500 focus:ring-violet-500"
                    />
                    <BookOpen className="w-4 h-4 text-amber-500 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-text-primary truncate">{usage.bookTitle}</p>
                      <p className="text-xs text-text-muted">
                        {t('settings.audio.clipCount', '{{count}} clip(s)', { count: usage.clipCount })}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border">
          <Button variant="secondary" onClick={onCancel} disabled={isDeleting}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={() => onConfirm(Array.from(selectedBooks))}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                {t('common.deleting', 'Deleting...')}
              </>
            ) : (
              t('settings.audio.confirmDelete', 'Delete permanently')
            )}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// =============================================================================
// AudioCard
// =============================================================================

export function AudioCard({ audio, onDeleted, onRenamed, className }: AudioCardProps) {
  const { t } = useTranslation();
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [deletePreview, setDeletePreview] = useState<DeletePreviewData | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleStartRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditName(audio.metadata?.name || 'Audio');
    setIsEditing(true);
    setTimeout(() => inputRef.current?.select(), 0);
  };

  const handleSaveRename = async () => {
    const trimmed = editName.trim();
    if (!trimmed || trimmed === (audio.metadata?.name || 'Audio')) {
      setIsEditing(false);
      return;
    }
    setIsSavingName(true);
    try {
      await apiClient.patch('/api/media/rename', { jobId: audio.id, name: trimmed });
      onRenamed?.(audio.id, trimmed);
      setIsEditing(false);
    } catch {
      // Error handled by apiClient (toast)
    } finally {
      setIsSavingName(false);
    }
  };

  const handleCancelRename = () => {
    if (!isSavingName) setIsEditing(false);
  };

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

  const handleDownload = () => {
    const fileId = extractFileIdFromProxyUrl(audio.fileUrl);
    const href = fileId
      ? `https://drive.google.com/uc?id=${fileId}&export=download`
      : audio.fileUrl;
    window.open(href, '_blank');
  };

  // Step 1: Fetch preview then show dialog
  const handleDelete = async () => {
    setIsLoadingPreview(true);
    try {
      const preview = await apiClient.get<DeletePreviewData>(
        `/api/media/audio/delete-preview?jobId=${audio.id}`,
      );
      setDeletePreview(preview);
    } catch {
      // If preview fails, show dialog without usages
      setDeletePreview({
        audio: { id: audio.id, name: audio.metadata?.name || 'Audio', exportType: 'user-audio' },
        usages: [],
      });
    } finally {
      setIsLoadingPreview(false);
    }
  };

  // Step 2: User confirms with selected timelines
  const handleConfirmDelete = async (removeFromTimelines: string[]) => {
    setIsDeleting(true);
    try {
      await apiClient.post('/api/media/audio/delete', {
        jobId: audio.id,
        removeFromTimelines: removeFromTimelines.length > 0 ? removeFromTimelines : undefined,
      });
      setDeletePreview(null);
      onDeleted?.(audio.id);
    } catch {
      // Error handled by apiClient
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCancelDelete = () => {
    if (!isDeleting) {
      setDeletePreview(null);
    }
  };

  const createdDateTime = new Date(audio.createdAt);
  const createdDate = createdDateTime.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const displayName = audio.metadata?.name || 'Audio';
  const duration = formatDuration(audio.metadata?.durationSeconds);
  const fileSize = formatFileSize(audio.fileSizeBytes);
  const scopeLabel = audio.metadata?.scope === 'global' ? 'Global' : 'Book';

  return (
    <>
      <div
        className={cn(
          'group relative bg-panel border border-border rounded-xl overflow-hidden transition-all duration-300 hover:border-violet-500/30 hover:shadow-lg',
          (isDeleting || isLoadingPreview) && 'opacity-50 pointer-events-none',
          className,
        )}
      >
        {/* Audio Preview Container */}
        <div className="relative aspect-square bg-highlight flex items-center justify-center">
          <Volume2 className="w-12 h-12 text-text-muted opacity-50" />

          {/* Duration Badge */}
          {duration && (
            <div className="absolute bottom-2 right-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-black/70 text-white">
                {duration}
              </span>
            </div>
          )}

          {/* Format Badge */}
          {audio.metadata?.format && (
            <div className="absolute top-2 left-2">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium backdrop-blur-sm bg-black/60 text-white uppercase">
                {audio.metadata.format}
              </span>
            </div>
          )}

          {/* Scope Badge */}
          <div className="absolute top-2 right-2">
            <span className={cn(
              'px-2 py-1 rounded-full text-[10px] font-medium backdrop-blur-sm',
              audio.metadata?.scope === 'global'
                ? 'bg-violet-500/80 text-white'
                : 'bg-green-500/80 text-white',
            )}>
              {scopeLabel}
            </span>
          </div>

          {/* Loading indicator for preview fetch */}
          {isLoadingPreview && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30 z-20">
              <Loader2 className="w-6 h-6 text-white animate-spin" />
            </div>
          )}

          {/* Hover Overlay */}
          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
            <IconButton
              onClick={handlePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              styleMode="tinted"
              size="md"
              variant="primary"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </IconButton>
            <IconButton
              onClick={handleDownload}
              aria-label={t('settings.audio.download', 'Download')}
              styleMode="tinted"
              size="md"
              variant="cta"
            >
              <Download className="w-4 h-4" />
            </IconButton>
            <IconButton
              onClick={handleStartRename}
              aria-label={t('settings.audio.rename', 'Rename')}
              styleMode="tinted"
              size="md"
              variant="primary"
            >
              <Pencil className="w-4 h-4" />
            </IconButton>
            <IconButton
              onClick={handleDelete}
              aria-label={t('settings.audio.delete', 'Delete')}
              styleMode="tinted"
              size="md"
              variant="danger"
            >
              <Trash2 className="w-4 h-4" />
            </IconButton>
          </div>
        </div>

        {/* Info Section */}
        <div className="p-3">
          {isEditing ? (
            <div className="flex items-center gap-1">
              <input
                ref={inputRef}
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveRename();
                  if (e.key === 'Escape') handleCancelRename();
                }}
                maxLength={100}
                disabled={isSavingName}
                className="flex-1 min-w-0 px-2 py-1 text-sm font-medium border-2 border-violet-500 rounded-lg bg-surface text-text-primary focus:outline-none"
                autoFocus
              />
              <IconButton
                onClick={handleSaveRename}
                aria-label={t('common.save', 'Save')}
                styleMode="outline"
                size="sm"
                variant="cta"
                disabled={isSavingName}
              >
                {isSavingName ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              </IconButton>
              <IconButton
                onClick={handleCancelRename}
                aria-label={t('common.cancel', 'Cancel')}
                styleMode="outline"
                size="sm"
                variant="muted"
                disabled={isSavingName}
              >
                <X className="w-3.5 h-3.5" />
              </IconButton>
            </div>
          ) : (
            <h3 className="font-medium text-text-primary text-sm truncate">{displayName}</h3>
          )}
          <p className="text-xs text-text-muted truncate mt-0.5">{audio.bookTitle}</p>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-xs text-text-muted">{createdDate}</p>
            {fileSize && <p className="text-xs text-text-muted">· {fileSize}</p>}
          </div>
        </div>
      </div>

      {/* Delete Preview Dialog */}
      {deletePreview && (
        <DeletePreviewDialog
          preview={deletePreview}
          isDeleting={isDeleting}
          onConfirm={handleConfirmDelete}
          onCancel={handleCancelDelete}
        />
      )}
    </>
  );
}

export default AudioCard;
