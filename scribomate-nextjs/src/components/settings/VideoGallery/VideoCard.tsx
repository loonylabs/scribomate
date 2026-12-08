'use client';

/**
 * VideoCard Component
 *
 * Displays a single video entry with metadata, type badge,
 * and delete functionality with cascade preview dialog.
 *
 * @since Media Gallery Feature
 */

import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  Download,
  Info,
  Trash2,
  Film,
  Upload,
  Clapperboard,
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
import type { GalleryVideo } from '@/lib/api/schemas/settings.schema';
import { cn } from '@/lib/utils';

export interface VideoCardProps {
  /** Video data from API */
  video: GalleryVideo;
  /** Callback after successful deletion */
  onDeleted?: (videoId: string) => void;
  /** Callback after successful rename */
  onRenamed?: (videoId: string, newName: string) => void;
  /** Additional CSS classes */
  className?: string;
}

// =============================================================================
// Types for delete preview
// =============================================================================

interface VideoUsage {
  bookId: string;
  bookTitle: string;
  clipIds: string[];
  clipCount: number;
}

interface DeletePreviewData {
  video: { id: string; name: string; exportType: string };
  usages: VideoUsage[];
}

// =============================================================================
// Helpers
// =============================================================================

function getExportTypeIcon(exportType: string) {
  switch (exportType) {
    case 'user-video':
      return <Upload className="w-3.5 h-3.5" />;
    case 'moment-video':
      return <Clapperboard className="w-3.5 h-3.5" />;
    case 'story-video':
      return <Film className="w-3.5 h-3.5" />;
    default:
      return <Film className="w-3.5 h-3.5" />;
  }
}

function getExportTypeLabel(exportType: string, t: (key: string, fallback: string) => string) {
  switch (exportType) {
    case 'user-video':
      return t('settings.videos.type.uploaded', 'Uploaded');
    case 'moment-video':
      return t('settings.videos.type.moment', 'Moment');
    case 'story-video':
      return t('settings.videos.type.story', 'Video Export');
    default:
      return t('settings.videos.type.video', 'Video');
  }
}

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

interface DeletePreviewDialogProps {
  preview: DeletePreviewData;
  isDeleting: boolean;
  onConfirm: (removeFromTimelines: string[]) => void;
  onCancel: () => void;
}

function DeletePreviewDialog({ preview, isDeleting, onConfirm, onCancel }: DeletePreviewDialogProps) {
  const { t } = useTranslation();
  // All usages selected by default
  const [selectedBooks, setSelectedBooks] = useState<Set<string>>(
    new Set(preview.usages.map((u) => u.bookId))
  );

  const toggleBook = (bookId: string) => {
    setSelectedBooks((prev) => {
      const next = new Set(prev);
      if (next.has(bookId)) {
        next.delete(bookId);
      } else {
        next.add(bookId);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    onConfirm(Array.from(selectedBooks));
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={isDeleting ? undefined : onCancel}
      />

      {/* Dialog */}
      <div className="relative bg-panel border border-border rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 px-6 pt-6 pb-4">
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20">
            <AlertTriangle className="w-5 h-5 text-red-500" />
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-semibold text-text-primary">
              {t('settings.videos.deleteTitle', 'Delete Video')}
            </h2>
            <p className="text-sm text-text-muted mt-0.5">
              {preview.video.name}
            </p>
          </div>
          {!isDeleting && (
            <button onClick={onCancel} className="p-1 text-text-muted hover:text-text-primary">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Content */}
        <div className="px-6 pb-4 space-y-4 max-h-[60vh] overflow-y-auto">
          {/* Will delete section */}
          <div>
            <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-2">
              {t('settings.videos.willDelete', 'Will be deleted')}
            </h3>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 text-sm">
                <Film className="w-4 h-4 text-red-500 flex-shrink-0" />
                <span className="text-text-primary">
                  {t('settings.videos.deleteGDrive', 'Video file from Google Drive')}
                </span>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 text-sm">
                <Trash2 className="w-4 h-4 text-red-500 flex-shrink-0" />
                <span className="text-text-primary">
                  {t('settings.videos.deleteRecord', 'Export record')}
                </span>
              </div>
            </div>
          </div>

          {/* Usages section */}
          {preview.usages.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-2">
                {t('settings.videos.usagesTitle', 'Timeline usages ({{count}})', {
                  count: preview.usages.length,
                })}
              </h3>
              <p className="text-xs text-text-muted mb-2">
                {t(
                  'settings.videos.usagesHint',
                  'Selected clips will be removed from the timeline.'
                )}
              </p>
              <div className="space-y-1.5">
                {preview.usages.map((usage) => (
                  <label
                    key={usage.bookId}
                    className={cn(
                      'flex items-center gap-3 px-3 py-2.5 rounded-lg cursor-pointer transition-colors',
                      selectedBooks.has(usage.bookId)
                        ? 'bg-amber-500/10 border border-amber-500/20'
                        : 'bg-highlight border border-transparent hover:bg-highlight-hover'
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
                        {t('settings.videos.clipCount', '{{count}} clip(s)', {
                          count: usage.clipCount,
                        })}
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
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={isDeleting}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="danger"
            onClick={handleConfirm}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                {t('common.deleting', 'Deleting...')}
              </>
            ) : (
              t('settings.videos.confirmDelete', 'Delete permanently')
            )}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// =============================================================================
// VideoCard
// =============================================================================

export function VideoCard({ video, onDeleted, onRenamed, className }: VideoCardProps) {
  const { t } = useTranslation();
  const [showDetails, setShowDetails] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [deletePreview, setDeletePreview] = useState<DeletePreviewData | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isUserUpload = video.exportType === 'user-video';

  const handleStartRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditName(video.metadata?.name || 'Video');
    setIsEditing(true);
    setTimeout(() => inputRef.current?.select(), 0);
  };

  const handleSaveRename = async () => {
    const trimmed = editName.trim();
    if (!trimmed || trimmed === (video.metadata?.name || 'Video')) {
      setIsEditing(false);
      return;
    }
    setIsSavingName(true);
    try {
      await apiClient.patch('/api/media/rename', { jobId: video.id, name: trimmed });
      onRenamed?.(video.id, trimmed);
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

  const handleDownload = () => {
    window.open(video.fileUrl, '_blank');
  };

  // Step 1: Fetch preview, then show dialog
  const handleDelete = async () => {
    setIsLoadingPreview(true);
    try {
      const preview = await apiClient.get<DeletePreviewData>(
        `/api/media/video/delete-preview?jobId=${video.id}`
      );
      setDeletePreview(preview);
    } catch {
      // If preview fails, show a simple dialog without usages
      setDeletePreview({
        video: { id: video.id, name: video.metadata?.name || 'Video', exportType: video.exportType },
        usages: [],
      });
    } finally {
      setIsLoadingPreview(false);
    }
  };

  // Step 2: User confirms deletion with selected timelines
  const handleConfirmDelete = async (removeFromTimelines: string[]) => {
    setIsDeleting(true);
    try {
      await apiClient.post('/api/media/video/delete', {
        jobId: video.id,
        removeFromTimelines: removeFromTimelines.length > 0 ? removeFromTimelines : undefined,
      });
      setDeletePreview(null);
      onDeleted?.(video.id);
    } catch {
      // Error handled by apiClient (toast)
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCancelDelete = () => {
    if (!isDeleting) {
      setDeletePreview(null);
    }
  };

  const createdDateTime = new Date(video.createdAt);
  const createdDate = createdDateTime.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const createdTime = createdDateTime.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });

  const displayName = video.metadata?.name || getExportTypeLabel(video.exportType, t);
  const duration = formatDuration(video.metadata?.durationSeconds);
  const fileSize = formatFileSize(video.fileSizeBytes);

  return (
    <>
      <div
        className={cn(
          'group relative bg-panel border border-border rounded-xl overflow-hidden transition-all duration-300 hover:border-violet-500/30 hover:shadow-lg',
          (isDeleting || isLoadingPreview) && 'opacity-50 pointer-events-none',
          className
        )}
      >
        {/* Video Preview Container */}
        <div className="relative aspect-video bg-highlight">
          <div className="absolute inset-0 flex items-center justify-center text-text-muted">
            <Film className="w-12 h-12 opacity-50" />
          </div>

          {/* Duration Badge */}
          {duration && (
            <div className="absolute bottom-2 right-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-black/70 text-white">
                {duration}
              </span>
            </div>
          )}

          {/* Loading indicator for preview fetch */}
          {isLoadingPreview && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30 z-20">
              <Loader2 className="w-6 h-6 text-white animate-spin" />
            </div>
          )}

          {/* Hover Overlay */}
          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
            <IconButton
              onClick={handleDownload}
              aria-label={t('settings.videos.download', 'Download')}
              styleMode="tinted"
              size="md"
              variant="cta"
            >
              <Download className="w-4 h-4" />
            </IconButton>
            {isUserUpload && (
              <IconButton
                onClick={handleStartRename}
                aria-label={t('settings.videos.rename', 'Rename')}
                styleMode="tinted"
                size="md"
                variant="primary"
              >
                <Pencil className="w-4 h-4" />
              </IconButton>
            )}
            <IconButton
              onClick={() => setShowDetails(!showDetails)}
              aria-label={t('settings.videos.details', 'Details')}
              styleMode="tinted"
              size="md"
              variant="info"
            >
              <Info className="w-4 h-4" />
            </IconButton>
            <IconButton
              onClick={handleDelete}
              aria-label={t('settings.videos.delete', 'Delete')}
              styleMode="tinted"
              size="md"
              variant="danger"
            >
              <Trash2 className="w-4 h-4" />
            </IconButton>
          </div>

          {/* Type Badge */}
          <div className="absolute top-2 left-2">
            <span className={cn(
              'inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium backdrop-blur-sm',
              video.exportType === 'story-video'
                ? 'bg-cyan-600/80 text-white'
                : 'bg-black/60 text-white'
            )}>
              {getExportTypeIcon(video.exportType)}
              {getExportTypeLabel(video.exportType, t)}
            </span>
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
          <p className="text-xs text-text-muted truncate mt-0.5">{video.bookTitle}</p>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-xs text-text-muted">{createdDate}</p>
            {fileSize && <p className="text-xs text-text-muted">· {fileSize}</p>}
          </div>
        </div>

        {/* Details Panel */}
        {showDetails && (
          <div className="absolute inset-0 bg-panel/95 backdrop-blur-sm p-4 overflow-y-auto z-10">
            <button
              onClick={() => setShowDetails(false)}
              className="absolute top-2 right-2 text-text-muted hover:text-text-primary"
            >
              ✕
            </button>

            <h4 className="font-medium text-text-primary text-sm mb-3">
              {t('settings.videos.detailsTitle', 'Video Details')}
            </h4>

            <dl className="space-y-2 text-xs">
              <div>
                <dt className="text-text-muted">{t('settings.videos.book', 'Book')}</dt>
                <dd className="text-text-primary">{video.bookTitle}</dd>
              </div>
              <div>
                <dt className="text-text-muted">{t('settings.videos.typeLabel', 'Type')}</dt>
                <dd className="text-text-primary">{getExportTypeLabel(video.exportType, t)}</dd>
              </div>
              <div>
                <dt className="text-text-muted">{t('settings.videos.created', 'Created')}</dt>
                <dd className="text-text-primary">{createdDate}, {createdTime}</dd>
              </div>
              <div>
                <dt className="text-text-muted">{t('settings.videos.format', 'Format')}</dt>
                <dd className="text-text-primary uppercase">{video.metadata?.format || 'mp4'}</dd>
              </div>
              {duration && (
                <div>
                  <dt className="text-text-muted">{t('settings.videos.duration', 'Duration')}</dt>
                  <dd className="text-text-primary">{duration}</dd>
                </div>
              )}
              {fileSize && (
                <div>
                  <dt className="text-text-muted">{t('settings.videos.fileSize', 'File Size')}</dt>
                  <dd className="text-text-primary">{fileSize}</dd>
                </div>
              )}
              {video.metadata?.aspectRatio && (
                <div>
                  <dt className="text-text-muted">{t('settings.videos.aspectRatio', 'Aspect Ratio')}</dt>
                  <dd className="text-text-primary">{video.metadata.aspectRatio}</dd>
                </div>
              )}
              {video.metadata?.scope && (
                <div>
                  <dt className="text-text-muted">{t('settings.videos.scope', 'Scope')}</dt>
                  <dd className="text-text-primary">
                    {video.metadata.scope === 'global'
                      ? t('settings.videos.scopeGlobal', 'Global')
                      : t('settings.videos.scopeBook', 'Book')}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </div>

      {/* Delete Preview Dialog (portal) */}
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

export default VideoCard;
