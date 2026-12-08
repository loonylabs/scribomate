/**
 * VideoSwapModal - Modal for swapping videos from history
 *
 * Displays the current video and all previously generated alternatives,
 * allowing the user to select a different video to use.
 *
 * @since TTV Gallery Feature
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Check, Loader2, AlertCircle, Film, Play } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { useVideoHistory, type HistoryVideo } from '@/lib/hooks/exports/useVideoHistory';
import { GDriveVideo } from '@/components/shared/GDriveVideo';
import { mediaRefFromProxyUrl } from '@/lib/storage/mediaRefFromProxyUrl';
import { cn } from '@/lib/utils';

// =============================================================================
// Types
// =============================================================================

export interface VideoSwapData {
  storagePath: string;
  videoUrl: string;
  prompt?: string;
  durationSeconds?: number;
  generatedAt: string;
  jobId: string;
}

export interface VideoSwapModalProps {
  /** Whether modal is open */
  isOpen: boolean;
  /** Close handler */
  onClose: () => void;
  /** Current video URL being displayed */
  currentVideoUrl: string;
  /** Title for the modal header */
  title: string;
  /** Book ID */
  bookId: string;
  /** Moment ID */
  momentId: string;
  /** Callback when video is swapped */
  onSwap: (videoData: VideoSwapData) => void;
  /** Whether swap is in progress */
  isSwapping?: boolean;
}

// =============================================================================
// Component
// =============================================================================

export function VideoSwapModal({
  isOpen,
  onClose,
  currentVideoUrl,
  title,
  bookId,
  momentId,
  onSwap,
  isSwapping = false,
}: VideoSwapModalProps) {
  const { t } = useTranslation();
  const [selectedVideo, setSelectedVideo] = useState<HistoryVideo | null>(null);
  const [previewVideo, setPreviewVideo] = useState<HistoryVideo | null>(null);

  // Fetch video history when modal is open
  const { videos, isLoading, error, refetch } = useVideoHistory({
    bookId,
    momentId,
    enabled: isOpen,
  });

  // Reset selection when modal closes
  React.useEffect(() => {
    if (!isOpen) {
      setSelectedVideo(null);
      setPreviewVideo(null);
    }
  }, [isOpen]);

  // Don't render if not open
  if (!isOpen) return null;

  // Filter out current video and get alternatives
  const alternativeVideos = videos.filter((v) => !v.isCurrent);
  const currentVideo = videos.find((v) => v.isCurrent);

  // Handle swap confirmation
  const handleConfirm = () => {
    if (!selectedVideo) return;

    // After Big-Bang migration the route returns `mediaRef` instead of a
    // signed URL. Persist the storagePath as videoUrl-equivalent so the
    // swap-handler chain (useMomentVideos.swapVideo) keeps working — its
    // own MediaRef lookup happens on the next history fetch.
    onSwap({
      storagePath: selectedVideo.storagePath,
      videoUrl: selectedVideo.storagePath,
      prompt: selectedVideo.prompt,
      durationSeconds: selectedVideo.durationSeconds,
      generatedAt: selectedVideo.createdAt,
      jobId: selectedVideo.id,
    });
  };

  // Format date for display
  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString(undefined, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-panel border border-border rounded-xl shadow-xl max-w-3xl w-full mx-4 max-h-[85vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="text-lg font-semibold text-text-primary">
            {t('video.swapVideoTitle', 'Swap Video')}: {title}
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-highlight-hover transition-colors"
            disabled={isSwapping}
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Preview area - shows selected or current video */}
          <div>
            <h3 className="text-sm font-medium text-text-secondary mb-2">
              {previewVideo
                ? t('video.preview', 'Preview')
                : t('video.currentVideo', 'Currently selected')}
            </h3>
            <div className="relative w-full max-w-md overflow-hidden rounded-lg border-2 border-primary aspect-video bg-black">
              {(() => {
                // Preview source: either the picked alternative's MediaRef
                // (post-Big-Bang the route returns it directly) or the
                // currently-active video URL (legacy proxy URL we wrap on
                // the fly).
                const previewMediaRef =
                  previewVideo?.mediaRef ??
                  (currentVideoUrl ? mediaRefFromProxyUrl(currentVideoUrl, 'moment-video') : null);
                const previewKey = previewVideo?.id ?? currentVideoUrl ?? 'no-preview';
                return previewMediaRef ? (
                <>
                  <GDriveVideo
                    key={previewKey}
                    mediaRef={previewMediaRef}
                    controls
                    className="w-full h-full object-contain"
                  />
                  {!previewVideo && (
                    <div className="absolute top-1 right-1 bg-primary text-white text-[10px] px-1.5 py-0.5 rounded">
                      {t('video.current', 'Current')}
                    </div>
                  )}
                  {(previewVideo?.durationSeconds || currentVideo?.durationSeconds) && (
                    <div className="absolute bottom-1 right-1 bg-black/70 text-white text-[10px] px-1.5 py-0.5 rounded">
                      {previewVideo?.durationSeconds || currentVideo?.durationSeconds}s
                    </div>
                  )}
                </>
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Film className="w-8 h-8 text-text-muted" />
                </div>
              );
              })()}
            </div>
          </div>

          {/* History Grid */}
          <div>
            <h3 className="text-sm font-medium text-text-secondary mb-2">
              {t('video.videoHistory', 'History')} ({alternativeVideos.length})
            </h3>

            {/* Loading State */}
            {isLoading && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            )}

            {/* Error State */}
            {error && !isLoading && (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <AlertCircle className="w-8 h-8 text-red-500 mb-2" />
                <p className="text-sm text-text-muted mb-2">{error}</p>
                <Button variant="secondary" size="sm" onClick={refetch}>
                  {t('common.retry', 'Retry')}
                </Button>
              </div>
            )}

            {/* Empty State */}
            {!isLoading && !error && alternativeVideos.length === 0 && (
              <div className="text-center py-8 text-text-muted">
                <Film className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p className="text-sm">
                  {t('video.noAlternativeVideos', 'No alternative videos available')}
                </p>
                <p className="text-xs mt-1">
                  {t('video.generateMoreToSwap', 'Generate more videos to swap between them')}
                </p>
              </div>
            )}

            {/* Video Grid */}
            {!isLoading && !error && alternativeVideos.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {alternativeVideos.map((video) => (
                  <button
                    key={video.id}
                    onClick={() => {
                      setSelectedVideo(video);
                      setPreviewVideo(video);
                    }}
                    className={cn(
                      'relative rounded-lg overflow-hidden border-2 transition-all aspect-video bg-black',
                      selectedVideo?.id === video.id
                        ? 'border-primary ring-2 ring-primary/30'
                        : 'border-border hover:border-primary/50'
                    )}
                  >
                    {/* Video thumbnail. If the route didn't surface a
                        MediaRef (legacy / Supabase) we render an empty
                        placeholder rather than forcing a raw <video src>
                        tag (which would cost Railway egress). */}
                    {video.mediaRef ? (
                      <GDriveVideo
                        mediaRef={video.mediaRef}
                        className="w-full h-full object-cover"
                        muted
                      />
                    ) : (
                      <div className="w-full h-full bg-surface" />
                    )}

                    {/* Play icon overlay */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-8 h-8 rounded-full bg-black/50 flex items-center justify-center">
                        <Play className="w-4 h-4 text-white ml-0.5" />
                      </div>
                    </div>

                    {/* Selection indicator */}
                    {selectedVideo?.id === video.id && (
                      <div className="absolute top-1 right-1 w-5 h-5 bg-primary rounded-full flex items-center justify-center">
                        <Check className="w-3 h-3 text-white" />
                      </div>
                    )}

                    {/* Duration badge */}
                    {video.durationSeconds && (
                      <div className="absolute top-1 left-1 bg-black/70 text-white text-[9px] px-1.5 py-0.5 rounded">
                        {video.durationSeconds}s
                      </div>
                    )}

                    {/* Date overlay */}
                    <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-1.5 py-0.5">
                      <span className="text-[10px] text-white">
                        {formatDate(video.createdAt)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-border">
          <Button variant="secondary" onClick={onClose} disabled={isSwapping}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="cta"
            onClick={handleConfirm}
            disabled={!selectedVideo || isSwapping}
          >
            {isSwapping ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t('video.swapping', 'Swapping...')}
              </>
            ) : (
              t('video.selectVideo', 'Select Video')
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default VideoSwapModal;
