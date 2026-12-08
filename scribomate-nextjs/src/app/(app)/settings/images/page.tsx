'use client';

/**
 * Media Gallery Page
 *
 * Displays all user-generated images and videos with tab navigation,
 * filtering, pagination, and deletion support.
 *
 * Tabs: Images | Videos | Audio
 *
 * @since Media Gallery Feature (extended from Image Gallery)
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ImageIcon,
  Film,
  Volume2,
  RefreshCw,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { BetaGuard } from '@/components/shared/BetaGuard';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { ImageCard, BookFilter } from '@/components/settings/ImageGallery';
import { VideoCard } from '@/components/settings/VideoGallery';
import { AudioCard } from '@/components/settings/AudioGallery';
import { apiClient } from '@/lib/services/api.client';
import type { ImageGalleryResponse, BookSummary } from '@/lib/api/schemas/settings.schema';
import type { VideoGalleryResponse } from '@/lib/api/schemas/settings.schema';
import type { AudioGalleryResponse } from '@/lib/api/schemas/settings.schema';
import { cn } from '@/lib/utils';

/** Number of items to load per page */
const PAGE_SIZE = 24;

type MediaTab = 'images' | 'videos' | 'audio';

/** Inline type filter toggle buttons */
function TypeFilterButtons({
  options,
  selected,
  onSelect,
}: {
  options: Array<{ value: string | null; label: string }>;
  selected: string | null;
  onSelect: (value: string | null) => void;
}) {
  return (
    <div className="flex items-center gap-1 px-1 py-1 rounded-lg border border-border bg-panel">
      {options.map((opt) => (
        <button
          key={opt.value ?? 'all'}
          onClick={() => onSelect(opt.value)}
          className={cn(
            'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
            selected === opt.value
              ? 'bg-violet-500/15 text-violet-500'
              : 'text-text-muted hover:text-text-primary hover:bg-highlight'
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function MediaGalleryContent() {
  const { t } = useTranslation();

  // Tab state
  const [activeTab, setActiveTab] = useState<MediaTab>('images');

  // Image state
  const [imageData, setImageData] = useState<ImageGalleryResponse | null>(null);
  const [isLoadingImages, setIsLoadingImages] = useState(true);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageBookId, setImageBookId] = useState<string | null>(null);
  const [imageExportType, setImageExportType] = useState<string | null>(null);
  const [imageSource, setImageSource] = useState<string | null>(null);
  const [imageOffset, setImageOffset] = useState(0);

  // Video state
  const [videoData, setVideoData] = useState<VideoGalleryResponse | null>(null);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoBookId, setVideoBookId] = useState<string | null>(null);
  const [videoExportType, setVideoExportType] = useState<string | null>(null);
  const [videoOffset, setVideoOffset] = useState(0);

  // Audio state
  const [audioData, setAudioData] = useState<AudioGalleryResponse | null>(null);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioBookId, setAudioBookId] = useState<string | null>(null);
  const [audioOffset, setAudioOffset] = useState(0);

  // Fetch images
  const fetchImages = useCallback(async () => {
    setIsLoadingImages(true);
    setImageError(null);
    try {
      const params = new URLSearchParams({
        limit: PAGE_SIZE.toString(),
        offset: imageOffset.toString(),
      });
      if (imageBookId) params.set('bookId', imageBookId);
      if (imageExportType) params.set('exportType', imageExportType);
      if (imageSource) params.set('source', imageSource);

      const response = await apiClient.get<ImageGalleryResponse>(
        `/api/settings/images?${params.toString()}`
      );
      setImageData(response);
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : t('settings.media.errorImages', 'Failed to load images')
      );
    } finally {
      setIsLoadingImages(false);
    }
  }, [imageBookId, imageExportType, imageSource, imageOffset, t]);

  // Fetch videos
  const fetchVideos = useCallback(async () => {
    setIsLoadingVideos(true);
    setVideoError(null);
    try {
      const params = new URLSearchParams({
        limit: PAGE_SIZE.toString(),
        offset: videoOffset.toString(),
      });
      if (videoBookId) params.set('bookId', videoBookId);
      if (videoExportType) params.set('exportType', videoExportType);

      const response = await apiClient.get<VideoGalleryResponse>(
        `/api/settings/videos?${params.toString()}`
      );
      setVideoData(response);
    } catch (err) {
      setVideoError(
        err instanceof Error ? err.message : t('settings.media.errorVideos', 'Failed to load videos')
      );
    } finally {
      setIsLoadingVideos(false);
    }
  }, [videoBookId, videoExportType, videoOffset, t]);

  // Fetch audio
  const fetchAudio = useCallback(async () => {
    setIsLoadingAudio(true);
    setAudioError(null);
    try {
      const params = new URLSearchParams({
        limit: PAGE_SIZE.toString(),
        offset: audioOffset.toString(),
      });
      if (audioBookId) params.set('bookId', audioBookId);

      const response = await apiClient.get<AudioGalleryResponse>(
        `/api/settings/audio?${params.toString()}`
      );
      setAudioData(response);
    } catch (err) {
      setAudioError(
        err instanceof Error ? err.message : t('settings.media.errorAudio', 'Failed to load audio')
      );
    } finally {
      setIsLoadingAudio(false);
    }
  }, [audioBookId, audioOffset, t]);

  // Load images on mount and when filters change
  useEffect(() => {
    fetchImages();
  }, [fetchImages]);

  // Load videos when tab is active or filters change
  useEffect(() => {
    if (activeTab === 'videos') {
      fetchVideos();
    }
  }, [activeTab, fetchVideos]);

  // Load audio when tab is active or filters change
  useEffect(() => {
    if (activeTab === 'audio') {
      fetchAudio();
    }
  }, [activeTab, fetchAudio]);

  // Handle video deletion - remove from local state
  const handleVideoDeleted = (videoId: string) => {
    setVideoData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        videos: prev.videos.filter((v) => v.id !== videoId),
        stats: { totalVideos: prev.stats.totalVideos - 1 },
        pagination: { ...prev.pagination, total: prev.pagination.total - 1 },
      };
    });
  };

  // Handle video rename - update name in local state
  const handleVideoRenamed = (videoId: string, newName: string) => {
    setVideoData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        videos: prev.videos.map((v) =>
          v.id === videoId
            ? { ...v, metadata: { ...v.metadata, name: newName } }
            : v,
        ),
      };
    });
  };

  // Handle audio rename - update name in local state
  const handleAudioRenamed = (audioId: string, newName: string) => {
    setAudioData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        audioFiles: prev.audioFiles.map((a) =>
          a.id === audioId
            ? { ...a, metadata: { ...a.metadata, name: newName } }
            : a,
        ),
      };
    });
  };

  // Handle audio deletion
  const handleAudioDeleted = (audioId: string) => {
    setAudioData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        audioFiles: prev.audioFiles.filter((a) => a.id !== audioId),
        stats: { totalAudio: prev.stats.totalAudio - 1 },
        pagination: { ...prev.pagination, total: prev.pagination.total - 1 },
      };
    });
  };

  // Map video books to BookSummary format for shared BookFilter
  const videoBooksAsSummary: BookSummary[] = (videoData?.books || []).map((b) => ({
    id: b.id,
    title: b.title,
    imageCount: b.videoCount,
  }));

  // Map audio books to BookSummary format
  const audioBooksAsSummary: BookSummary[] = (audioData?.books || []).map((b) => ({
    id: b.id,
    title: b.title,
    imageCount: b.audioCount,
  }));

  const isLoading = activeTab === 'images' ? isLoadingImages : activeTab === 'videos' ? isLoadingVideos : isLoadingAudio;
  const currentError = activeTab === 'images' ? imageError : activeTab === 'videos' ? videoError : audioError;
  const handleRefresh = activeTab === 'images' ? fetchImages : activeTab === 'videos' ? fetchVideos : fetchAudio;

  return (
    <ScreenLayout>
      {/* Decorative background glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
      </div>

      <div className="container mx-auto px-6 py-12 max-w-6xl relative z-10">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/20">
              <ImageIcon className="w-6 h-6 text-violet-500" />
            </div>
            <h1 className="text-4xl font-serif font-bold text-text-primary">
              {t('settings.media.title', 'Media Gallery')}
            </h1>
          </div>
          <div className="h-[2px] w-20 bg-gradient-to-r from-violet-600 to-cyan-500 rounded-full mb-4" />
          <p className="text-text-secondary">
            {t('settings.media.subtitle', 'Manage your generated images, videos and audio')}
          </p>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 mb-6 border-b border-border">
          <button
            onClick={() => setActiveTab('images')}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px',
              activeTab === 'images'
                ? 'text-violet-500 border-violet-500'
                : 'text-text-muted border-transparent hover:text-text-primary'
            )}
          >
            <ImageIcon className="w-4 h-4" />
            {t('settings.media.tabImages', 'Images')}
            {imageData && (
              <span className="text-xs px-1.5 py-0.5 bg-highlight rounded">
                {imageData.stats.totalImages}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('videos')}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px',
              activeTab === 'videos'
                ? 'text-violet-500 border-violet-500'
                : 'text-text-muted border-transparent hover:text-text-primary'
            )}
          >
            <Film className="w-4 h-4" />
            {t('settings.media.tabVideos', 'Videos')}
            {videoData && (
              <span className="text-xs px-1.5 py-0.5 bg-highlight rounded">
                {videoData.stats.totalVideos}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('audio')}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px',
              activeTab === 'audio'
                ? 'text-violet-500 border-violet-500'
                : 'text-text-muted border-transparent hover:text-text-primary'
            )}
          >
            <Volume2 className="w-4 h-4" />
            {t('settings.media.tabAudio', 'Audio')}
            {audioData && (
              <span className="text-xs px-1.5 py-0.5 bg-highlight rounded">
                {audioData.stats.totalAudio}
              </span>
            )}
          </button>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-4 mb-6 flex-wrap">
          {activeTab === 'images' && imageData && (
            <>
              <BookFilter
                books={imageData.books}
                selectedBookId={imageBookId}
                onSelect={(id) => { setImageBookId(id); setImageOffset(0); }}
              />
              <TypeFilterButtons
                options={[
                  { value: null, label: t('settings.media.filterAll', 'All') },
                  { value: 'character-image', label: t('settings.images.type.character', 'Character') },
                  { value: 'section-image', label: t('settings.images.type.section', 'Section') },
                ]}
                selected={imageExportType}
                onSelect={(v) => { setImageExportType(v); setImageOffset(0); }}
              />
              <TypeFilterButtons
                options={[
                  { value: null, label: t('settings.media.filterAll', 'All') },
                  { value: 'upload', label: t('settings.images.source.uploaded', 'Uploaded') },
                  { value: 'generated', label: t('settings.images.source.generated', 'Generated') },
                ]}
                selected={imageSource}
                onSelect={(v) => { setImageSource(v); setImageOffset(0); }}
              />
            </>
          )}
          {activeTab === 'videos' && videoData && (
            <>
              <BookFilter
                books={videoBooksAsSummary}
                selectedBookId={videoBookId}
                onSelect={(id) => { setVideoBookId(id); setVideoOffset(0); }}
              />
              <TypeFilterButtons
                options={[
                  { value: null, label: t('settings.media.filterAll', 'All') },
                  { value: 'user-video', label: t('settings.videos.type.uploaded', 'Uploaded') },
                  { value: 'moment-video', label: t('settings.videos.type.moment', 'Moment') },
                  { value: 'story-video', label: t('settings.videos.type.story', 'Video Export') },
                ]}
                selected={videoExportType}
                onSelect={(v) => { setVideoExportType(v); setVideoOffset(0); }}
              />
            </>
          )}
          {activeTab === 'audio' && audioData && (
            <BookFilter
              books={audioBooksAsSummary}
              selectedBookId={audioBookId}
              onSelect={(id) => { setAudioBookId(id); setAudioOffset(0); }}
            />
          )}

          {/* Refresh Button */}
          <button
            onClick={handleRefresh}
            disabled={isLoading}
            className="p-2 rounded-lg border border-border hover:border-violet-500/30 transition-colors disabled:opacity-50"
            title={t('settings.media.refresh', 'Refresh')}
          >
            <RefreshCw className={`w-4 h-4 text-text-muted ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Loading State */}
        {isLoading && ((activeTab === 'images' && !imageData) || (activeTab === 'videos' && !videoData) || (activeTab === 'audio' && !audioData)) && (
          <div className="flex items-center justify-center py-24">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-violet-500" />
          </div>
        )}

        {/* Error State */}
        {currentError && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6 text-center">
            <p className="text-red-500 mb-4">{currentError}</p>
            <button
              onClick={handleRefresh}
              className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-500 rounded-lg transition-colors"
            >
              {t('common.retry', 'Retry')}
            </button>
          </div>
        )}

        {/* ==================== IMAGES TAB ==================== */}
        {activeTab === 'images' && !isLoadingImages && !imageError && (
          <>
            {/* Empty State */}
            {imageData?.images.length === 0 && (
              <div className="text-center py-24">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-highlight mb-4">
                  <ImageIcon className="w-8 h-8 text-text-muted" />
                </div>
                <h3 className="text-lg font-medium text-text-primary mb-2">
                  {imageBookId
                    ? t('settings.images.noImagesForBook', 'No images for this book')
                    : t('settings.images.noImages', 'No images yet')}
                </h3>
                <p className="text-text-muted max-w-md mx-auto">
                  {t(
                    'settings.images.noImagesHint',
                    'Generate protagonist or section images in your books to see them here.'
                  )}
                </p>
              </div>
            )}

            {/* Image Grid */}
            {imageData && imageData.images.length > 0 && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 mb-8">
                  {imageData.images.map((image) => (
                    <ImageCard key={image.id} image={image} />
                  ))}
                </div>

                {/* Load More */}
                {imageData.pagination.hasMore && (
                  <div className="text-center">
                    <button
                      onClick={() => setImageOffset((prev) => prev + PAGE_SIZE)}
                      disabled={isLoadingImages}
                      className="px-6 py-3 bg-violet-500/10 hover:bg-violet-500/20 text-violet-500 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {isLoadingImages
                        ? t('common.loading', 'Loading...')
                        : t('settings.images.loadMore', 'Load More')}
                    </button>
                    <p className="text-xs text-text-muted mt-2">
                      {t('settings.images.showing', 'Showing {{count}} of {{total}}', {
                        count: imageData.images.length,
                        total: imageData.pagination.total,
                      })}
                    </p>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ==================== VIDEOS TAB ==================== */}
        {activeTab === 'videos' && !isLoadingVideos && !videoError && (
          <>
            {/* Empty State */}
            {videoData?.videos.length === 0 && (
              <div className="text-center py-24">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-highlight mb-4">
                  <Film className="w-8 h-8 text-text-muted" />
                </div>
                <h3 className="text-lg font-medium text-text-primary mb-2">
                  {videoBookId
                    ? t('settings.videos.noVideosForBook', 'No videos for this book')
                    : t('settings.videos.noVideos', 'No videos yet')}
                </h3>
                <p className="text-text-muted max-w-md mx-auto">
                  {t(
                    'settings.videos.noVideosHint',
                    'Upload or generate videos in your books to see them here.'
                  )}
                </p>
              </div>
            )}

            {/* Video Grid */}
            {videoData && videoData.videos.length > 0 && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 mb-8">
                  {videoData.videos.map((video) => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      onDeleted={handleVideoDeleted}
                      onRenamed={handleVideoRenamed}
                    />
                  ))}
                </div>

                {/* Load More */}
                {videoData.pagination.hasMore && (
                  <div className="text-center">
                    <button
                      onClick={() => setVideoOffset((prev) => prev + PAGE_SIZE)}
                      disabled={isLoadingVideos}
                      className="px-6 py-3 bg-violet-500/10 hover:bg-violet-500/20 text-violet-500 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {isLoadingVideos
                        ? t('common.loading', 'Loading...')
                        : t('settings.videos.loadMore', 'Load More')}
                    </button>
                    <p className="text-xs text-text-muted mt-2">
                      {t('settings.videos.showing', 'Showing {{count}} of {{total}}', {
                        count: videoData.videos.length,
                        total: videoData.pagination.total,
                      })}
                    </p>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* ==================== AUDIO TAB ==================== */}
        {activeTab === 'audio' && !isLoadingAudio && !audioError && (
          <>
            {/* Empty State */}
            {audioData?.audioFiles.length === 0 && (
              <div className="text-center py-24">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-highlight mb-4">
                  <Volume2 className="w-8 h-8 text-text-muted" />
                </div>
                <h3 className="text-lg font-medium text-text-primary mb-2">
                  {audioBookId
                    ? t('settings.audio.noAudioForBook', 'No audio for this book')
                    : t('settings.audio.noAudio', 'No audio yet')}
                </h3>
                <p className="text-text-muted max-w-md mx-auto">
                  {t(
                    'settings.audio.noAudioHint',
                    'Upload audio files via the SFX picker in the timeline editor to see them here.'
                  )}
                </p>
              </div>
            )}

            {/* Audio Grid */}
            {audioData && audioData.audioFiles.length > 0 && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 mb-8">
                  {audioData.audioFiles.map((audio) => (
                    <AudioCard
                      key={audio.id}
                      audio={audio}
                      onDeleted={handleAudioDeleted}
                      onRenamed={handleAudioRenamed}
                    />
                  ))}
                </div>

                {/* Load More */}
                {audioData.pagination.hasMore && (
                  <div className="text-center">
                    <button
                      onClick={() => setAudioOffset((prev) => prev + PAGE_SIZE)}
                      disabled={isLoadingAudio}
                      className="px-6 py-3 bg-violet-500/10 hover:bg-violet-500/20 text-violet-500 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {isLoadingAudio
                        ? t('common.loading', 'Loading...')
                        : t('settings.audio.loadMore', 'Load More')}
                    </button>
                    <p className="text-xs text-text-muted mt-2">
                      {t('settings.audio.showing', 'Showing {{count}} of {{total}}', {
                        count: audioData.audioFiles.length,
                        total: audioData.pagination.total,
                      })}
                    </p>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </ScreenLayout>
  );
}

export default function MediaGalleryPage() {
  return (
    <BetaGuard>
      <OfflineGate>
        <MediaGalleryContent />
      </OfflineGate>
    </BetaGuard>
  );
}
