'use client';

// src/components/SeriesManager/SeriesDnaStep.tsx
/**
 * Series DNA Step - View/edit series-level entities.
 * Shows genre, setting, audience, narrative, style as cards.
 * Main plot/theme editable with AI generation.
 */

import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Sparkles,
  MapPin,
  Target,
  Pen,
  BookOpen,
  Scroll,
  Dna,
} from 'lucide-react';
import { Button } from '@/components/design-system';
import { SeriesDnaCard } from './SeriesDnaCard';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import type { Series, SeriesData } from '@/types/series.types';

interface SeriesDnaStepProps {
  series: Series;
}

export const SeriesDnaStep: React.FC<SeriesDnaStepProps> = ({ series }) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { updateSeriesDataField } = useSeries();
  const [isGeneratingPlot, setIsGeneratingPlot] = useState(false);
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const sd = series.seriesData;

  const handleEditDna = useCallback((fieldName: string) => {
    // Confirmation dialog before editing series-level DNA
    const confirmed = window.confirm(
      t('seriesManager.dna.editConfirmation',
        `This data applies to the entire series. Changes will affect all episodes. Are you sure you want to edit ${fieldName}?`,
        { entity: fieldName }
      )
    );
    if (!confirmed) return;

    // For now, navigate to world editor or show inline editor
    toast.info(t('seriesManager.dna.editHint', 'Use the Book Creator to regenerate this entity for the series.'));
  }, [t, toast]);

  const handleGeneratePlot = useCallback(async () => {
    setIsGeneratingPlot(true);
    try {
      const response = await apiClient.post<{
        success: boolean;
        data: { plots: Array<{ mainPlot: string; mainTheme: string; overarchingConflict: string }> };
      }>('/api/ai/series/plot', {
        userInstruction: buildPlotPrompt(series),
        model: 'gemini-2.5-flash',
        bookLanguage: 'en',
      });

      if (response.success && response.data.plots.length > 0) {
        const plot = response.data.plots[0];
        await updateSeriesDataField(series.id, {
          mainPlot: plot.mainPlot,
          mainTheme: plot.mainTheme,
        });
        toast.success(t('seriesManager.dna.plotGenerated', 'Main plot generated'));
      }
    } catch {
      toast.error(t('seriesManager.dna.plotError', 'Failed to generate plot'));
    } finally {
      setIsGeneratingPlot(false);
    }
  }, [series, updateSeriesDataField, t, toast]);

  const handleSaveMainPlot = useCallback(async () => {
    if (editingField === 'mainPlot') {
      await updateSeriesDataField(series.id, { mainPlot: editValue });
      setEditingField(null);
      setEditValue('');
      toast.success(t('common.saved', 'Saved'));
    } else if (editingField === 'mainTheme') {
      await updateSeriesDataField(series.id, { mainTheme: editValue });
      setEditingField(null);
      setEditValue('');
      toast.success(t('common.saved', 'Saved'));
    }
  }, [editingField, editValue, series.id, updateSeriesDataField, t, toast]);

  const DNA_ENTITIES = [
    { key: 'genre', label: t('genre.panel.title', 'Genre'), icon: Sparkles, data: sd.genre },
    { key: 'setting', label: t('setting.panel.title', 'Setting'), icon: MapPin, data: sd.setting },
    { key: 'audience', label: t('audience.panel.title', 'Audience'), icon: Target, data: sd.audience },
    { key: 'narrative', label: t('narrative.panel.title', 'Narrative'), icon: Pen, data: sd.narrative },
    { key: 'style', label: t('style.panel.title', 'Style'), icon: BookOpen, data: sd.style },
  ];

  return (
    <div className="space-y-6">
      {/* Series DNA Header */}
      <div className="flex items-center gap-3">
        <Dna className="w-6 h-6 text-accent-violet" />
        <div>
          <h2 className="text-lg font-semibold text-text-primary">
            {t('seriesManager.dna.title', 'Series DNA')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t('seriesManager.dna.subtitle', 'These entities apply to all episodes in the series.')}
          </p>
        </div>
      </div>

      {/* Entity Cards */}
      <div className="space-y-3">
        {DNA_ENTITIES.map((entity) => (
          <SeriesDnaCard
            key={entity.key}
            label={entity.label}
            entityName={entity.data?.name}
            description={entity.data?.description}
            icon={entity.icon}
            isEmpty={!entity.data}
            onEdit={() => handleEditDna(entity.label)}
          />
        ))}
      </div>

      {/* Main Plot / Theme */}
      <div className="border-t border-border pt-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Scroll className="w-5 h-5 text-accent-violet" />
            <h3 className="text-base font-semibold text-text-primary">
              {t('seriesManager.dna.mainPlot', 'Main Plot & Theme')}
            </h3>
          </div>
          <Button
            variant="cta"
            size="sm"
            onClick={handleGeneratePlot}
            disabled={isGeneratingPlot}
          >
            <Sparkles className="w-4 h-4" />
            <span>{isGeneratingPlot
              ? t('common.generating', 'Generating...')
              : t('seriesManager.dna.generatePlot', 'Generate')
            }</span>
          </Button>
        </div>

        {/* Main Plot */}
        <div className="p-4 rounded-xl border-2 border-border bg-panel">
          <p className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2">
            {t('seriesManager.dna.plotLabel', 'Overarching Plot')}
          </p>
          {editingField === 'mainPlot' ? (
            <div className="space-y-2">
              <textarea
                className="w-full p-2 rounded-lg border border-border bg-surface text-text-primary text-sm resize-none focus:outline-none focus:ring-2 focus:ring-accent-violet/50"
                rows={3}
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                autoFocus
              />
              <div className="flex gap-2">
                <Button variant="cta" size="sm" onClick={handleSaveMainPlot}>
                  {t('common.save', 'Save')}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setEditingField(null)}>
                  {t('common.cancel', 'Cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <p
              className="text-sm text-text-primary cursor-pointer hover:bg-highlight-hover rounded p-1 -m-1 transition-colors"
              onClick={() => {
                setEditingField('mainPlot');
                setEditValue(sd.mainPlot || '');
              }}
            >
              {sd.mainPlot || (
                <span className="text-text-muted italic">
                  {t('seriesManager.dna.noPlot', 'Click to add or generate a main plot')}
                </span>
              )}
            </p>
          )}
        </div>

        {/* Main Theme */}
        <div className="p-4 rounded-xl border-2 border-border bg-panel">
          <p className="text-xs font-medium text-text-muted uppercase tracking-wider mb-2">
            {t('seriesManager.dna.themeLabel', 'Main Theme')}
          </p>
          {editingField === 'mainTheme' ? (
            <div className="space-y-2">
              <textarea
                className="w-full p-2 rounded-lg border border-border bg-surface text-text-primary text-sm resize-none focus:outline-none focus:ring-2 focus:ring-accent-violet/50"
                rows={2}
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                autoFocus
              />
              <div className="flex gap-2">
                <Button variant="cta" size="sm" onClick={handleSaveMainPlot}>
                  {t('common.save', 'Save')}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setEditingField(null)}>
                  {t('common.cancel', 'Cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <p
              className="text-sm text-text-primary cursor-pointer hover:bg-highlight-hover rounded p-1 -m-1 transition-colors"
              onClick={() => {
                setEditingField('mainTheme');
                setEditValue(sd.mainTheme || '');
              }}
            >
              {sd.mainTheme || (
                <span className="text-text-muted italic">
                  {t('seriesManager.dna.noTheme', 'Click to add or generate a main theme')}
                </span>
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

function buildPlotPrompt(series: Series): string {
  const sd = series.seriesData;
  const parts = [`Series: "${series.title}"`];
  if (sd.genre) parts.push(`Genre: ${sd.genre.name || 'Unknown'}`);
  if (sd.setting) parts.push(`Setting: ${sd.setting.name || 'Unknown'}`);
  if (sd.audience) parts.push(`Audience: ${sd.audience.name || 'Unknown'}`);

  return `Generate an overarching main plot and theme for this book series.\n\n${parts.join('\n')}\n\nCreate a compelling plot arc that can span multiple episodes, with a clear main theme and central conflict.`;
}
