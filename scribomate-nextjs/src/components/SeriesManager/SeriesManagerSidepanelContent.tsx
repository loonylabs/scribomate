'use client';

// src/components/SeriesManager/SeriesManagerSidepanelContent.tsx
/**
 * Sidepanel content for the Series Manager.
 * Shows step progress, episode overview, activation button, and Series SEO.
 */

import React, { useCallback, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import {
  Dna,
  Lightbulb,
  ListOrdered,
  Zap,
  Users,
  BookOpen,
  Check,
  Circle,
  Pencil,
  X,
  Tag,
} from 'lucide-react';
import { Button, IconButton } from '@/components/design-system';
import { SeriesPlaylistSeoModal } from '@/components/shared/ExportStudio/SeriesPlaylistSeoModal';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useModelSelection } from '@/lib/contexts/ModelSelectionContext';
import { useToast } from '@/lib/hooks/useToast';
import { cn } from '@/lib/utils';

import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import type { Series, SeriesEpisode, EpisodeStatus, SeoMetadata, SeriesData } from '@/types/series.types';

interface SeriesManagerSidepanelContentProps {
  series: Series;
  episodes: SeriesEpisode[];
  currentStep: string;
  onStepChange: (step: string) => void;
}

export const SeriesManagerSidepanelContent: React.FC<SeriesManagerSidepanelContentProps> = ({
  series,
  episodes,
  currentStep,
  onStepChange,
}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();
  const { updateSeries, updateSeriesDataField } = useSeries();
  const { getSelectedModel } = useModelSelection();

  // Inline title editing
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState(series.title || '');
  const [isSaving, setIsSaving] = useState(false);

  // Series SEO Modal state
  const [showSeoModal, setShowSeoModal] = useState(false);
  const [seoData, setSeoData] = useState<SeoMetadata | null>(null);
  const [isGeneratingSeo, setIsGeneratingSeo] = useState(false);

  const handleSaveTitle = useCallback(async () => {
    if (!editTitle.trim()) {
      toast.error(t('seriesManager.renameTitleEmpty', 'Title cannot be empty'));
      return;
    }
    try {
      setIsSaving(true);
      await updateSeries(series.id, { title: editTitle.trim() });
      setIsEditingTitle(false);
      toast.success(t('seriesManager.renameTitleSuccess', 'Title updated'));
    } catch {
      toast.error(t('seriesManager.renameTitleError', 'Failed to update title'));
    } finally {
      setIsSaving(false);
    }
  }, [editTitle, updateSeries, series.id, toast, t]);

  const handleCancelTitle = useCallback(() => {
    setEditTitle(series.title || '');
    setIsEditingTitle(false);
  }, [series.title]);

  const handleActivate = useCallback(async () => {
    try {
      await updateSeries(series.id, { status: 'active' });
      toast.success(t('seriesManager.activated', 'Series activated'));
    } catch {
      toast.error(t('seriesManager.activateError', 'Failed to activate series'));
    }
  }, [series.id, updateSeries, t, toast]);

  // Load SEO data when modal opens
  useEffect(() => {
    if (showSeoModal) {
      const seriesData = series.seriesData as SeriesData | undefined;
      setSeoData(seriesData?.seo || null);
    }
  }, [showSeoModal, series.seriesData]);

  const handleGenerateSeo = useCallback(async () => {
    setIsGeneratingSeo(true);
    try {
      const requestBody = {
        seriesId: series.id,
        model: getSelectedModel('generate-series-seo-metadata'),
      };

      let seoResult: SeoMetadata | undefined;
      let quotaInfo: { creditsUsed?: number; creditsRemaining?: number; costInDollars?: number } | undefined;

      const r = await postViaJobPipeline<{ seo: SeoMetadata }>(
        '/api/ai/seo/series/generate/initiate',
        requestBody,
        { context: 'SeriesManagerSidepanelContent.generateSeo' },
      );
      seoResult = r.data.seo;
      quotaInfo = {
        creditsUsed: r.quotaInfo.creditsUsed,
        creditsRemaining: 0,
        costInDollars: r.quotaInfo.costDollars ?? 0,
      };

      if (seoResult) {
        setSeoData(seoResult);
        const message = t('seo.generated', 'SEO metadata generated');
        if (quotaInfo) {
          toast.successWithQuota(message, quotaInfo);
        } else {
          toast.success(message);
        }
      }
    } catch (err) {
      if (err instanceof InsufficientCreditsError) {
        notifyCredits(err);
        return;
      }
      toast.error(
        err instanceof Error ? err.message : t('seo.generateError', 'Failed to generate SEO metadata')
      );
    } finally {
      setIsGeneratingSeo(false);
    }
  }, [series.id, t, toast]);

  const handleSaveSeo = useCallback(async (seo: SeoMetadata) => {
    try {
      // Use atomic field update for cleaner series_data merging
      await updateSeriesDataField(series.id, { seo });
      setSeoData(seo);
      toast.success(t('seo.saved', 'SEO metadata saved'));
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('seo.saveError', 'Failed to save SEO metadata')
      );
    }
  }, [series.id, updateSeriesDataField, t, toast]);

  const STEPS = [
    { key: 'dna', icon: Dna, label: t('seriesManager.dna.label', 'Series DNA') },
    { key: 'ideas', icon: Lightbulb, label: t('seriesManager.ideas.label', 'Episode Ideas') },
    { key: 'episodes', icon: ListOrdered, label: t('seriesManager.episodes.label', 'Episodes') },
  ];

  // Episode status counts
  const ideaCount = episodes.filter((e) => e.status === 'idea').length;
  const inProgressCount = episodes.filter((e) => e.status === 'in_progress').length;
  const completedCount = episodes.filter((e) => e.status === 'completed').length;

  return (
    <div className="p-4 space-y-6">
      {/* Series Title & Status */}
      <div>
        {isEditingTitle ? (
          <div className="space-y-2">
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full px-3 py-1.5 border-2 border-accent-violet rounded-lg bg-panel text-text-primary focus:outline-none text-lg font-bold"
              autoFocus
              disabled={isSaving}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveTitle();
                if (e.key === 'Escape') handleCancelTitle();
              }}
            />
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={handleCancelTitle} disabled={isSaving}>
                <X className="w-4 h-4" />
              </Button>
              <Button variant="cta" size="sm" onClick={handleSaveTitle} disabled={isSaving || !editTitle.trim()}>
                <Check className="w-4 h-4" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 group">
            <h3 className="text-lg font-bold text-text-primary truncate flex-1">
              {series.title || t('seriesManager.untitled', 'Untitled Series')}
            </h3>
            <button
              onClick={() => {
                setEditTitle(series.title || '');
                setIsEditingTitle(true);
              }}
              className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-lg hover:bg-highlight-hover text-text-muted hover:text-text-primary shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <div className="flex items-center gap-2 mt-1">
          <span
            className={cn(
              'px-2 py-0.5 text-[10px] font-medium rounded-full uppercase tracking-wider',
              series.status === 'active'
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'bg-text-muted/10 text-text-muted'
            )}
          >
            {series.status === 'active' ? t('seriesManager.active', 'Active') : t('seriesManager.draft', 'Draft')}
          </span>
          <span className="text-xs text-text-muted">
            {episodes.length} {t('seriesManager.episodes.label', 'Episodes')}
          </span>
        </div>
      </div>

      {/* Activate Series */}
      {series.status === 'draft' && (
        <Button variant="cta" size="sm" className="w-full" onClick={handleActivate}>
          <Zap className="w-4 h-4" />
          <span>{t('seriesManager.activate', 'Activate Series')}</span>
        </Button>
      )}

      {/* Step Navigation */}
      <div className="space-y-1">
        <p className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2">
          {t('seriesManager.steps', 'Steps')}
        </p>
        {STEPS.map((step) => {
          const isActive = currentStep === step.key;
          return (
            <button
              key={step.key}
              onClick={() => onStepChange(step.key)}
              className={cn(
                'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all',
                isActive
                  ? 'bg-accent-violet/10 text-accent-violet'
                  : 'text-text-secondary hover:bg-highlight-hover hover:text-text-primary'
              )}
            >
              <step.icon className="w-4 h-4 shrink-0" />
              <span className="text-sm font-medium">{step.label}</span>
            </button>
          );
        })}
      </div>

      {/* Episode Summary */}
      {episodes.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-text-muted uppercase tracking-wider">
            {t('seriesManager.episodeOverview', 'Episode Overview')}
          </p>
          <div className="space-y-1.5">
            {ideaCount > 0 && (
              <StatusRow
                icon={Circle}
                label={t('seriesManager.episodes.status.idea', 'Ideas')}
                count={ideaCount}
                color="text-text-muted"
              />
            )}
            {inProgressCount > 0 && (
              <StatusRow
                icon={BookOpen}
                label={t('seriesManager.episodes.status.in_progress', 'In Progress')}
                count={inProgressCount}
                color="text-accent-violet"
              />
            )}
            {completedCount > 0 && (
              <StatusRow
                icon={Check}
                label={t('seriesManager.episodes.status.completed', 'Completed')}
                count={completedCount}
                color="text-emerald-500"
              />
            )}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="pt-2 border-t border-border space-y-1">
        <button
          onClick={() => router.push(`/world-editor?worldId=${series.worldId}`)}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-text-secondary hover:bg-highlight-hover hover:text-text-primary transition-all"
        >
          <Users className="w-4 h-4 shrink-0" />
          <span className="text-sm font-medium">
            {t('seriesManager.manageCharacters', 'Manage Characters')}
          </span>
        </button>
        <button
          onClick={() => setShowSeoModal(true)}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-text-secondary hover:bg-highlight-hover hover:text-text-primary transition-all"
        >
          <Tag className="w-4 h-4 shrink-0" />
          <span className="text-sm font-medium">
            {t('seriesManager.playlistSeo', 'Playlist SEO')}
          </span>
        </button>
      </div>

      {/* Series Playlist SEO Modal (legacy flat shape) */}
      <SeriesPlaylistSeoModal
        isOpen={showSeoModal}
        onClose={() => setShowSeoModal(false)}
        seoData={seoData}
        entityTitle={series.title || t('seriesManager.untitled', 'Untitled Series')}
        entityId={series.id}
        isGenerating={isGeneratingSeo}
        onGenerate={handleGenerateSeo}
        onSave={handleSaveSeo}
      />
    </div>
  );
};

// --- StatusRow helper ---

interface StatusRowProps {
  icon: React.ElementType;
  label: string;
  count: number;
  color: string;
}

const StatusRow: React.FC<StatusRowProps> = ({ icon: Icon, label, count, color }) => (
  <div className="flex items-center justify-between px-2 py-1">
    <div className="flex items-center gap-2">
      <Icon className={cn('w-3.5 h-3.5', color)} />
      <span className="text-xs text-text-secondary">{label}</span>
    </div>
    <span className={cn('text-xs font-medium', color)}>{count}</span>
  </div>
);
