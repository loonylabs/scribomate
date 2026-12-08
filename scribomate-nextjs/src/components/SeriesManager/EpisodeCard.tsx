'use client';

// src/components/SeriesManager/EpisodeCard.tsx
/**
 * Card component for a single episode in the Series Manager.
 * Shows episode title, description, status badge, and action buttons.
 */

import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, Play, Trash2, Eye, GripVertical, MessageSquare, Pencil, Check, X, FileText, Loader2, Tag } from 'lucide-react';
import { Button, IconButton } from '@/components/design-system';
import { cn } from '@/lib/utils';
import type { SeriesEpisode, EpisodeStatus } from '@/types/series.types';

interface EpisodeCardProps {
  episode: SeriesEpisode;
  bookTitle?: string;
  /** Starts the episode in the Book Creator. Omitted for non-admins, who get
   *  "Brainstorm" instead — the Book Creator is an admin-only surface. */
  onStartEpisode?: (episode: SeriesEpisode) => void;
  onBrainstormEpisode?: (episode: SeriesEpisode) => void;
  onViewBook: (episode: SeriesEpisode) => void;
  onSyncTitle?: (episode: SeriesEpisode) => void;
  onEditTitle?: (episode: SeriesEpisode, newTitle: string) => Promise<void>;
  onDelete: (episode: SeriesEpisode) => void;
  onGenerateSummary?: (episode: SeriesEpisode) => Promise<void>;
  isGeneratingSummary?: boolean;
  /** Open SEO metadata modal for this episode */
  onOpenSeo?: (episode: SeriesEpisode) => void;
}

const STATUS_STYLES: Record<EpisodeStatus, string> = {
  idea: 'bg-text-muted/10 text-text-muted',
  in_progress: 'bg-accent-violet/10 text-accent-violet',
  completed: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
};

const STATUS_LABELS: Record<EpisodeStatus, string> = {
  idea: 'Idea',
  in_progress: 'In Progress',
  completed: 'Completed',
};

export const EpisodeCard: React.FC<EpisodeCardProps> = ({
  episode,
  bookTitle,
  onStartEpisode,
  onBrainstormEpisode,
  onViewBook,
  onSyncTitle,
  onEditTitle,
  onDelete,
  onGenerateSummary,
  isGeneratingSummary,
  onOpenSeo,
}) => {
  const { t } = useTranslation();
  const status = episode.status as EpisodeStatus;

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState(episode.title || '');
  const [isSaving, setIsSaving] = useState(false);

  const handleSaveTitle = useCallback(async () => {
    if (!editTitle.trim() || !onEditTitle) return;
    try {
      setIsSaving(true);
      await onEditTitle(episode, editTitle.trim());
      setIsEditingTitle(false);
    } catch {
      // error toast handled by parent
    } finally {
      setIsSaving(false);
    }
  }, [editTitle, onEditTitle, episode]);

  const handleCancelTitle = useCallback(() => {
    setEditTitle(episode.title || '');
    setIsEditingTitle(false);
  }, [episode.title]);

  return (
    <div className="p-4 rounded-xl border-2 border-border bg-panel hover:border-accent-violet/30 transition-all group">
      <div className="flex items-start gap-3">
        {/* Drag handle placeholder */}
        <div className="shrink-0 mt-1 text-text-muted/40 cursor-grab">
          <GripVertical className="w-4 h-4" />
        </div>

        {/* Episode number */}
        <div className="shrink-0 w-8 h-8 rounded-full bg-accent-violet/10 flex items-center justify-center">
          <span className="text-sm font-bold text-accent-violet">
            {episode.episodeNumber}
          </span>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            {isEditingTitle ? (
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-0.5 border-2 border-accent-violet rounded-md bg-panel text-text-primary focus:outline-none text-sm font-semibold"
                  autoFocus
                  disabled={isSaving}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveTitle();
                    if (e.key === 'Escape') handleCancelTitle();
                  }}
                />
                <button onClick={handleCancelTitle} disabled={isSaving} className="p-1 rounded hover:bg-highlight-hover text-text-muted">
                  <X className="w-3.5 h-3.5" />
                </button>
                <button onClick={handleSaveTitle} disabled={isSaving || !editTitle.trim()} className="p-1 rounded hover:bg-highlight-hover text-accent-violet disabled:opacity-40">
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <h4
                className={cn(
                  'text-sm font-semibold text-text-primary truncate',
                  onEditTitle && 'cursor-pointer hover:text-accent-violet transition-colors'
                )}
                onClick={() => {
                  if (!onEditTitle) return;
                  setEditTitle(episode.title || '');
                  setIsEditingTitle(true);
                }}
                title={onEditTitle ? t('seriesManager.episodes.clickToRename', 'Click to rename') : undefined}
              >
                {episode.title || t('seriesManager.episodes.untitled', 'Untitled Episode')}
              </h4>
            )}
            <span
              className={cn(
                'px-2 py-0.5 text-[10px] font-medium rounded-full uppercase tracking-wider shrink-0',
                STATUS_STYLES[status]
              )}
            >
              {t(`seriesManager.episodes.status.${status}`, STATUS_LABELS[status])}
            </span>
          </div>
          {episode.description && (
            <p className="text-xs text-text-secondary line-clamp-2">
              {episode.description}
            </p>
          )}
          {episode.episodeData?.bookSummary && (
            <p className="text-xs text-text-muted mt-1 line-clamp-2 italic">
              {episode.episodeData.bookSummary}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          {!episode.bookId && onBrainstormEpisode && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => onBrainstormEpisode(episode)}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t('seriesManager.episodes.brainstorm', 'Brainstorm')}</span>
            </Button>
          )}
          {!episode.bookId && onStartEpisode && (
            <Button
              variant="cta"
              size="sm"
              onClick={() => onStartEpisode(episode)}
            >
              <Play className="w-3.5 h-3.5" />
              <span>{t('seriesManager.episodes.start', 'Start')}</span>
            </Button>
          )}
          {episode.bookId && onGenerateSummary && (
            <IconButton
              size="sm"
              styleMode="outline"
              variant="primary"
              onClick={() => onGenerateSummary(episode)}
              disabled={isGeneratingSummary}
              tooltip={t('seriesManager.episodes.generateSummary', 'Generate Summary')}
            >
              {isGeneratingSummary ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
            </IconButton>
          )}
          {episode.bookId && onOpenSeo && (
            <IconButton
              size="sm"
              styleMode="outline"
              variant="primary"
              onClick={() => onOpenSeo(episode)}
              tooltip={t('seriesManager.episodes.seoMetadata', 'SEO Metadata')}
            >
              <Tag className="w-3.5 h-3.5" />
            </IconButton>
          )}
          {episode.bookId && (
            <Button
              variant="nav"
              size="sm"
              onClick={() => onViewBook(episode)}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{t('seriesManager.episodes.viewBook', 'View')}</span>
            </Button>
          )}
          {bookTitle && bookTitle !== episode.title && onSyncTitle && (
            <IconButton
              size="sm"
              styleMode="outline"
              variant="primary"
              onClick={() => onSyncTitle(episode)}
              tooltip={t('seriesManager.episodes.syncTitle', 'Use book title: {{title}}', { title: bookTitle })}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </IconButton>
          )}
          <IconButton
            size="sm"
            styleMode="outline"
            variant="danger"
            onClick={() => onDelete(episode)}
            tooltip={t('common.delete', 'Delete')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </IconButton>
        </div>
      </div>
    </div>
  );
};
