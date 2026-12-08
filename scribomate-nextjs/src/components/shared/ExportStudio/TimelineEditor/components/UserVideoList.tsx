/**
 * UserVideoList Component
 *
 * Renders a list of user-uploaded videos with name, duration, scope badge,
 * and "already on timeline" indicator.
 *
 * @since User Video Library v1.0 (Story 2)
 */

'use client';

import React from 'react';
import { Film, Clock, Check, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { UserVideo } from '@/lib/hooks/media/useUserVideos';

// =============================================================================
// Types
// =============================================================================

interface UserVideoListProps {
  videos: UserVideo[];
  isLoading: boolean;
  onSelect: (video: UserVideo) => void;
  existingVideoIds?: Set<string>;
}

// =============================================================================
// Helpers
// =============================================================================

function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds.toFixed(1)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// =============================================================================
// Components
// =============================================================================

function UserVideoItem({
  video,
  isOnTimeline,
  onSelect,
}: {
  video: UserVideo;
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
      {/* Icon */}
      <div className="relative w-10 h-10 rounded overflow-hidden flex-shrink-0 bg-gradient-to-br from-violet-600 to-mint-500 flex items-center justify-center">
        <Film className="w-5 h-5 text-white/80" />
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-text-primary truncate group-hover:text-violet-600 dark:group-hover:text-violet-400">
          {video.name}
        </p>
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <span className="flex items-center gap-0.5">
            <Clock className="w-3 h-3" />
            {formatDuration(video.durationSeconds)}
          </span>
          <span>{formatFileSize(video.fileSizeBytes)}</span>
        </div>
      </div>

      {/* Scope badge */}
      <span
        className={
          video.scope === 'global'
            ? 'px-2 py-0.5 rounded-full text-[10px] font-medium bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300'
            : 'px-2 py-0.5 rounded-full text-[10px] font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
        }
      >
        {video.scope === 'global'
          ? t('export.timelineEditor.videoLibrary.badgeGlobal', 'Global')
          : t('export.timelineEditor.videoLibrary.badgeBook', 'This Book')}
      </span>

      {/* Already on timeline indicator */}
      {isOnTimeline && (
        <RichTooltip content={t('export.timelineEditor.videoOnTimeline', 'Already on timeline')} size="compact">
          <div aria-label={t('export.timelineEditor.videoOnTimeline', 'Already on timeline')} className="flex-shrink-0 flex items-center gap-1 text-xs text-mint-600 dark:text-mint-400">
            <Check className="w-3.5 h-3.5" />
          </div>
        </RichTooltip>
      )}
    </button>
  );
}

// =============================================================================
// Main Component
// =============================================================================

export function UserVideoList({
  videos,
  isLoading,
  onSelect,
  existingVideoIds,
}: UserVideoListProps) {
  const { t } = useTranslation();
  const existingIds = existingVideoIds ?? new Set<string>();

  // Loading state
  if (isLoading) {
    return (
      <div className="space-y-2">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-16 rounded-lg bg-highlight animate-pulse"
          />
        ))}
      </div>
    );
  }

  // Empty state
  if (videos.length === 0) {
    return (
      <div className="text-center py-6">
        <Upload className="w-8 h-8 text-text-muted mx-auto mb-2" />
        <p className="text-sm text-text-muted">
          {t('export.timelineEditor.videoLibrary.noVideos', 'No uploaded videos yet')}
        </p>
      </div>
    );
  }

  // Video list
  return (
    <div className="space-y-1.5">
      {videos.map((video) => (
        <UserVideoItem
          key={video.id}
          video={video}
          isOnTimeline={existingIds.has(video.id)}
          onSelect={() => onSelect(video)}
        />
      ))}
    </div>
  );
}
