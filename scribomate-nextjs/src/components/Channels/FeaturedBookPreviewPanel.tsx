/**
 * Right panel for PDFViewerModal when previewing a featured book.
 * Shows: audio player, summary, metadata badges, platform links, and CTA.
 *
 * @since Featured Book Preview
 */

'use client';

import React, { useState, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Pause, Volume2 } from 'lucide-react';
import { Button } from '@/components/design-system';
import { PlatformLinks } from './PlatformLinks';
import type { BookPlatformLinks } from '@/lib/types/cms.types';

interface FeaturedBookPreviewPanelProps {
  bookTitle: string;
  seoDescription: string | null;
  audioUrl: string | null;
  genre?: string;
  audience?: string;
  locale: string;
  platformLinks: BookPlatformLinks;
  seoKeywords?: string[] | null;
}

export function FeaturedBookPreviewPanel({
  bookTitle,
  seoDescription,
  audioUrl,
  genre,
  audience,
  locale,
  platformLinks,
  seoKeywords,
}: FeaturedBookPreviewPanelProps) {
  const { t } = useTranslation();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);

  const languageLabel = locale === 'de' ? 'Deutsch' : 'English';

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
    } else {
      audio.play();
    }
    setIsPlaying(!isPlaying);
  }, [isPlaying]);

  const handleTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audio.duration) return;
    setProgress((audio.currentTime / audio.duration) * 100);
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (audio) setDuration(audio.duration);
  }, []);

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    setProgress(0);
  }, []);

  const handleSeek = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !audio.duration) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const percent = (e.clientX - rect.left) / rect.width;
    audio.currentTime = percent * audio.duration;
  }, []);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="p-4 space-y-5">
      {/* Audio Player */}
      {audioUrl && (
        <div className="space-y-2">
          <audio
            ref={audioRef}
            src={audioUrl}
            preload="metadata"
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={handleLoadedMetadata}
            onEnded={handleEnded}
            onPause={() => setIsPlaying(false)}
            onPlay={() => setIsPlaying(true)}
          />

          <button
            onClick={togglePlay}
            className="w-full flex items-center gap-3 p-3 rounded-xl bg-accent-violet/10 hover:bg-accent-violet/20 border border-accent-violet/20 transition-colors"
          >
            <div className="w-10 h-10 rounded-full bg-accent-violet flex items-center justify-center shrink-0">
              {isPlaying ? (
                <Pause className="w-5 h-5 text-white" />
              ) : (
                <Play className="w-5 h-5 text-white ml-0.5" />
              )}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <p className="text-sm font-medium text-text-primary truncate">
                {bookTitle}
              </p>
              <p className="text-xs text-text-muted">
                {duration > 0 ? formatTime(duration) : t('featured.audio', 'Audio')}
              </p>
            </div>
            <Volume2 className="w-4 h-4 text-text-muted shrink-0" />
          </button>

          {/* Progress bar */}
          <div
            className="h-1.5 bg-border rounded-full cursor-pointer overflow-hidden"
            onClick={handleSeek}
          >
            <div
              className="h-full bg-accent-violet rounded-full transition-[width] duration-100"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Summary */}
      {seoDescription && (
        <div>
          <h4 className="text-sm font-semibold text-text-primary mb-1">
            {t('featured.summary', 'Summary')}
          </h4>
          <p className="text-sm text-text-secondary leading-relaxed">
            {seoDescription}
          </p>
        </div>
      )}

      {/* Metadata */}
      <div className="flex flex-wrap gap-2">
        {genre && (
          <span className="px-2 py-1 text-xs rounded-md bg-panel border border-border text-text-secondary">
            {genre}
          </span>
        )}
        {audience && (
          <span className="px-2 py-1 text-xs rounded-md bg-panel border border-border text-text-secondary">
            {audience}
          </span>
        )}
        <span className="px-2 py-1 text-xs rounded-md bg-panel border border-border text-text-secondary">
          {languageLabel}
        </span>
      </div>

      {/* Keywords */}
      {seoKeywords && seoKeywords.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {seoKeywords.map((kw) => (
            <span
              key={kw}
              className="px-2 py-0.5 text-xs rounded-full bg-accent-violet/10 text-accent-violet border border-accent-violet/20"
            >
              {kw}
            </span>
          ))}
        </div>
      )}

      {/* Platform Links */}
      <PlatformLinks platforms={platformLinks} size="sm" />

      {/* CTA */}
      <div className="pt-2 border-t border-border">
        <p className="text-sm text-text-secondary mb-2">
          {t('channels.cta.subtitle', 'Create your own AI-powered stories')}
        </p>
        <Button
          variant="cta"
          size="sm"
          onClick={() => {
            window.location.href = '/mode-type-selection';
          }}
          className="w-full"
        >
          {t('channels.cta.button', 'Get started')}
        </Button>
      </div>
    </div>
  );
}
