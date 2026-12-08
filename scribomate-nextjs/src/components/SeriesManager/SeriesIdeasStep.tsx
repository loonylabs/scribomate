'use client';

// src/components/SeriesManager/SeriesIdeasStep.tsx
/**
 * Episode Ideas step - Generate episode ideas via AI.
 * Uses CommandInput pattern similar to Book Creator entity steps.
 */

import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Lightbulb, Plus, Check } from 'lucide-react';
import { Button } from '@/components/design-system';
import { CommandInput } from '@/components/shared/CommandInput/CommandInput';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { cn } from '@/lib/utils';
import type { Series, SeriesEpisode } from '@/types/series.types';
import type { SeriesIdeaDetails } from '@/usecases/ai-usecases/series-manager';

interface SeriesIdeasStepProps {
  series: Series;
  episodes: SeriesEpisode[];
}

export const SeriesIdeasStep: React.FC<SeriesIdeasStepProps> = ({
  series,
  episodes,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { createEpisode } = useSeries();

  const [prompt, setPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [generatedIdeas, setGeneratedIdeas] = useState<SeriesIdeaDetails[]>([]);
  const [addedIdeas, setAddedIdeas] = useState<Set<number>>(new Set());

  const handleGenerate = useCallback(async () => {
    setIsLoading(true);
    setGeneratedIdeas([]);
    setAddedIdeas(new Set());

    try {
      const sd = series.seriesData;
      const existingEpisodes = episodes.map((e) => ({
        title: e.title,
        description: e.description || '',
      }));

      const contextParts = [
        prompt,
        '',
        `Series: "${series.title}"`,
        sd.genre ? `Genre: ${sd.genre.name}` : null,
        sd.setting ? `Setting: ${sd.setting.name}` : null,
        sd.audience ? `Audience: ${sd.audience.name}` : null,
        sd.mainPlot ? `Main Plot: ${sd.mainPlot}` : null,
        existingEpisodes.length > 0
          ? `\nExisting episodes:\n${existingEpisodes.map((e, i) => `${i + 1}. ${e.title}`).join('\n')}`
          : null,
        '\nGenerate 3 new episode ideas that build on the series and existing episodes.',
      ].filter(Boolean);

      const response = await apiClient.post<{
        success: boolean;
        data: { ideas: SeriesIdeaDetails[] };
      }>('/api/ai/series/ideas', {
        userInstruction: contextParts.join('\n'),
        model: 'gemini-2.5-flash',
        bookLanguage: 'en',
      });

      if (response.success && response.data.ideas) {
        setGeneratedIdeas(response.data.ideas);
      }
    } catch {
      toast.error(t('seriesManager.ideas.generateError', 'Failed to generate ideas'));
    } finally {
      setIsLoading(false);
    }
  }, [prompt, series, episodes, t, toast]);

  const handleAddIdea = useCallback(async (idea: SeriesIdeaDetails, index: number) => {
    try {
      const nextEpisodeNumber = episodes.length + addedIdeas.size + 1;
      await createEpisode(series.id, idea.title, {
        description: idea.description + (idea.plotHook ? `\n\nPlot Hook: ${idea.plotHook}` : ''),
        episodeNumber: nextEpisodeNumber,
      });
      setAddedIdeas((prev) => new Set(prev).add(index));
      toast.success(t('seriesManager.ideas.added', 'Episode idea added'));
    } catch {
      toast.error(t('seriesManager.ideas.addError', 'Failed to add idea'));
    }
  }, [series.id, episodes.length, addedIdeas.size, createEpisode, t, toast]);

  const handleAddAll = useCallback(async () => {
    for (let i = 0; i < generatedIdeas.length; i++) {
      if (!addedIdeas.has(i)) {
        await handleAddIdea(generatedIdeas[i], i);
      }
    }
  }, [generatedIdeas, addedIdeas, handleAddIdea]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Lightbulb className="w-6 h-6 text-accent-violet" />
        <div>
          <h2 className="text-lg font-semibold text-text-primary">
            {t('seriesManager.ideas.title', 'Episode Ideas')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t('seriesManager.ideas.subtitle', 'Generate AI-powered episode ideas for your series.')}
          </p>
        </div>
      </div>

      {/* Command Input */}
      <CommandInput
        value={prompt}
        onChange={setPrompt}
        onSubmit={handleGenerate}
        placeholder={t('seriesManager.ideas.placeholder', 'Describe what kind of episodes you want...')}
        isLoading={isLoading}
        isDisabled={isLoading}
        useCase="generate-series-ideas"
        isCollapsed={generatedIdeas.length > 0}
        promptRequired={false}
      />

      {/* Add All action bar */}
      {generatedIdeas.length > 0 && addedIdeas.size < generatedIdeas.length && (
        <div className="flex justify-end">
          <Button variant="cta" size="sm" onClick={handleAddAll}>
            <Plus className="w-4 h-4" />
            <span>{t('seriesManager.ideas.addAll', 'Add All')}</span>
          </Button>
        </div>
      )}

      {/* Generated Ideas */}
      {generatedIdeas.length > 0 && (
        <div className="space-y-3">
          {generatedIdeas.map((idea, index) => {
            const isAdded = addedIdeas.has(index);
            return (
              <div
                key={index}
                className={cn(
                  'p-4 rounded-xl border-2 transition-all',
                  isAdded
                    ? 'border-emerald-500/30 bg-emerald-500/5'
                    : 'border-border bg-panel hover:border-accent-violet/30'
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-semibold text-text-primary">
                      {idea.title}
                    </h4>
                    <p className="text-xs text-text-secondary mt-1">
                      {idea.description}
                    </p>
                    {idea.plotHook && (
                      <p className="text-xs text-text-muted mt-2">
                        <span className="font-medium">{t('seriesManager.ideas.plotHook', 'Plot Hook')}:</span>{' '}
                        {idea.plotHook}
                      </p>
                    )}
                  </div>
                  <Button
                    variant={isAdded ? 'secondary' : 'cta'}
                    size="sm"
                    onClick={() => handleAddIdea(idea, index)}
                    disabled={isAdded}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{t('seriesManager.ideas.added', 'Added')}</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('seriesManager.ideas.add', 'Add')}</span>
                      </>
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Empty state */}
      {generatedIdeas.length === 0 && !isLoading && (
        <div className="text-center py-12 px-4 rounded-xl border-2 border-dashed border-border">
          <Lightbulb className="w-10 h-10 text-text-muted mx-auto mb-3" />
          <p className="text-sm text-text-muted">
            {t('seriesManager.ideas.empty', 'Use the input above to generate episode ideas for your series.')}
          </p>
        </div>
      )}
    </div>
  );
};
