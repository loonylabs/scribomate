/**
 * VideoPickerModal Component
 *
 * Modal for selecting videos to add to the timeline.
 * Tabbed interface: "AI Videos" (TTV) and "My Videos" (user uploads).
 *
 * @since Timeline Video Editor Feature v1.1 (Add Video to Timeline)
 * @updated v1.2 - Added "My Videos" tab with upload + library (Story VL02)
 */

'use client';

import React, { useMemo, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Film, Clock, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { VideoUploadDropzone } from './VideoUploadDropzone';
import { UserVideoList } from './UserVideoList';
import { useUserVideos, type UserVideo } from '@/lib/hooks/media/useUserVideos';
import { cn } from '@/lib/utils';
import type { MomentVideoState } from '@/lib/ttv/types';
import { GDriveImage } from '@/components/shared/GDriveImage';

/**
 * Video item with additional display info
 */
export interface AvailableVideo {
  momentId: string;
  sectionId: string;
  sectionName: string;
  momentTitle: string;
  videoUrl: string;
  storagePath?: string;
  durationSeconds: number;
  thumbnailUrl?: string;
  prompt?: string;
}

type VideoPickerTab = 'ai' | 'my';

interface VideoPickerModalProps {
  /** Whether the modal is visible */
  visible: boolean;
  /** Close the modal */
  onClose: () => void;
  /** Available videos to display */
  availableVideos: AvailableVideo[];
  /** Callback when a video is selected */
  onSelect: (video: AvailableVideo) => void;
  /** IDs of videos already on the timeline (to show indicator) */
  existingVideoMomentIds?: string[];
  /** Current book ID (for per-book video uploads and listing) */
  bookId?: string;
}

/**
 * Format duration in seconds to MM:SS or just seconds
 */
function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds.toFixed(1)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Single video item in the picker
 */
function VideoItem({
  video,
  isOnTimeline,
  onSelect,
}: {
  video: AvailableVideo;
  isOnTimeline: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      onClick={onSelect}
      className="w-full flex items-center gap-3 p-3 rounded-lg border border-border bg-surface hover:bg-highlight-hover hover:border-violet-500/50 transition-colors text-left group"
    >
      {/* Thumbnail */}
      <div className="relative w-20 h-12 rounded overflow-hidden flex-shrink-0 bg-black">
        {video.thumbnailUrl ? (
          <GDriveImage
            src={video.thumbnailUrl}
            alt={video.momentTitle}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-violet-600 to-mint-500">
            <Film className="w-5 h-5 text-white/80" />
          </div>
        )}
        {/* Video badge */}
        <div className="absolute bottom-0.5 right-0.5 px-1 py-0.5 bg-black/70 rounded text-[10px] text-white flex items-center gap-0.5">
          <Film className="w-2.5 h-2.5" />
          <span>{formatDuration(video.durationSeconds)}</span>
        </div>
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-primary truncate group-hover:text-violet-600 dark:group-hover:text-violet-400">
          {video.momentTitle}
        </p>
        <p className="text-xs text-text-muted truncate">
          {video.sectionName}
        </p>
      </div>

      {/* Already on timeline indicator */}
      {isOnTimeline && (
        <RichTooltip content={t('export.timelineEditor.videoOnTimeline', 'Already on timeline')} size="compact">
          <div className="flex-shrink-0 flex items-center gap-1 text-xs text-mint-600 dark:text-mint-400">
            <Check className="w-3.5 h-3.5" />
          </div>
        </RichTooltip>
      )}
    </button>
  );
}

/**
 * Section group in the video picker
 */
function SectionGroup({
  sectionName,
  videos,
  existingVideoMomentIds,
  onSelect,
}: {
  sectionName: string;
  videos: AvailableVideo[];
  existingVideoMomentIds: Set<string>;
  onSelect: (video: AvailableVideo) => void;
}) {
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-medium text-text-muted uppercase tracking-wide px-1">
        {sectionName}
      </h4>
      <div className="space-y-1.5">
        {videos.map((video) => (
          <VideoItem
            key={video.momentId}
            video={video}
            isOnTimeline={existingVideoMomentIds.has(video.momentId)}
            onSelect={() => onSelect(video)}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * VideoPickerModal - Select a video to add to the timeline
 */
export function VideoPickerModal({
  visible,
  onClose,
  availableVideos,
  onSelect,
  existingVideoMomentIds = [],
  bookId,
}: VideoPickerModalProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<VideoPickerTab>('ai');

  // User videos hook (only active when modal is visible)
  const userVideos = useUserVideos(visible ? bookId : undefined);

  // Group AI videos by section
  const videosBySection = useMemo(() => {
    const grouped = new Map<string, { sectionName: string; videos: AvailableVideo[] }>();

    for (const video of availableVideos) {
      const existing = grouped.get(video.sectionId);
      if (existing) {
        existing.videos.push(video);
      } else {
        grouped.set(video.sectionId, {
          sectionName: video.sectionName,
          videos: [video],
        });
      }
    }

    return Array.from(grouped.values());
  }, [availableVideos]);

  // Convert existing IDs to Set for fast lookup
  const existingIdsSet = useMemo(
    () => new Set(existingVideoMomentIds),
    [existingVideoMomentIds]
  );

  // Handle AI video selection
  const handleSelect = (video: AvailableVideo) => {
    onSelect(video);
    onClose();
  };

  // Handle uploaded video selection -> convert to AvailableVideo
  const handleSelectUploadedVideo = useCallback((video: UserVideo) => {
    const availableVideo: AvailableVideo = {
      momentId: video.id,
      sectionId: 'user-upload',
      sectionName: video.scope === 'global'
        ? t('export.timelineEditor.videoLibrary.scopeGlobal', 'Global')
        : t('export.timelineEditor.videoLibrary.scopeBook', 'This Book'),
      momentTitle: video.name,
      videoUrl: video.fileUrl,
      storagePath: video.mediaRef?.kind === 'gdrive' ? video.mediaRef.fileId : undefined,
      durationSeconds: video.durationSeconds,
    };
    onSelect(availableVideo);
    onClose();
  }, [onSelect, onClose, t]);

  // Handle keyboard
  React.useEffect(() => {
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
      aria-label={t('export.timelineEditor.addVideo', 'Add Video')}
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-[10000] animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-panel border border-border rounded-xl shadow-xl w-full max-w-md max-h-[80vh] flex flex-col animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
          <div className="flex items-center gap-2">
            <Film className="w-5 h-5 text-violet-500" />
            <h3 className="font-semibold text-text-primary">
              {t('export.timelineEditor.addVideo', 'Add Video')}
            </h3>
          </div>
          <RichTooltip content={t('common.close', 'Close')} size="compact">
            <button
              onClick={onClose}
              className="p-1.5 text-text-muted hover:text-text-primary hover:bg-highlight-hover rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </RichTooltip>
        </div>

        {/* Tab bar */}
        <div className="flex border-b border-border flex-shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={cn(
              'flex-1 px-4 py-2.5 text-sm font-medium transition-colors relative',
              activeTab === 'ai'
                ? 'text-violet-600 dark:text-violet-400'
                : 'text-text-muted hover:text-text-secondary',
            )}
          >
            {t('export.timelineEditor.videoLibrary.tabAiVideos', 'AI Videos')}
            {activeTab === 'ai' && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-violet-500" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('my')}
            className={cn(
              'flex-1 px-4 py-2.5 text-sm font-medium transition-colors relative',
              activeTab === 'my'
                ? 'text-violet-600 dark:text-violet-400'
                : 'text-text-muted hover:text-text-secondary',
            )}
          >
            {t('export.timelineEditor.videoLibrary.tabMyVideos', 'My Videos')}
            {activeTab === 'my' && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-violet-500" />
            )}
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {activeTab === 'ai' ? (
            /* AI Videos Tab */
            availableVideos.length === 0 ? (
              <div className="text-center py-8">
                <Film className="w-10 h-10 text-text-muted mx-auto mb-3" />
                <p className="text-sm text-text-muted">
                  {t(
                    'export.timelineEditor.noVideosAvailable',
                    'No videos available. Generate videos in the AI Video tab first.'
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-text-secondary">
                  {t(
                    'export.timelineEditor.selectVideoToAdd',
                    'Select a video to add to the end of the timeline.'
                  )}
                </p>
                {videosBySection.map((section) => (
                  <SectionGroup
                    key={section.sectionName}
                    sectionName={section.sectionName}
                    videos={section.videos}
                    existingVideoMomentIds={existingIdsSet}
                    onSelect={handleSelect}
                  />
                ))}
              </div>
            )
          ) : (
            /* My Videos Tab */
            <div className="space-y-4">
              <VideoUploadDropzone
                onUpload={userVideos.uploadVideo}
                isUploading={userVideos.isUploading}
                uploadError={userVideos.uploadError}
                bookId={bookId}
              />
              <UserVideoList
                videos={userVideos.videos}
                isLoading={userVideos.isLoading}
                onSelect={handleSelectUploadedVideo}
                existingVideoIds={existingIdsSet}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-border flex-shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.cancel', 'Cancel')}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
