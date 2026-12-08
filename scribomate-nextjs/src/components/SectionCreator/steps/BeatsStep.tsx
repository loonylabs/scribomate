'use client';

/**
 * BeatsStep - First step in Section Creator wizard
 * Generates and selects story beats for a section
 * Features:
 * - ChatGPT-style prompt input with auto-expand
 * - Glass container styling for results
 * - Pin toggle for beat suggestions
 * - Auto-scroll to results after generation
 */

import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Music, Loader2, Wand2, Pin, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CommandInput } from '@/components/shared/CommandInput';
import { useAutoScrollToResults } from '@/lib/hooks/useAutoScrollToResults';
import type { BeatSuggestion } from '@/types/ScribomateBookData';

export interface BeatsStepProps {
  suggestions: BeatSuggestion[];
  selectedBeat: BeatSuggestion | undefined;
  onSelectBeat: (beat: BeatSuggestion) => void;
  onGenerate: (prompt: string) => void;
  isLoading: boolean;
  isPinned: (beatId: string) => boolean;
  onTogglePin: (beatId: string) => void;
}

export function BeatsStep({
  suggestions,
  selectedBeat,
  onSelectBeat,
  onGenerate,
  isLoading,
  isPinned,
  onTogglePin,
}: BeatsStepProps) {
  const { t } = useTranslation();
  const [prompt, setPrompt] = React.useState('');
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to results after generation
  useAutoScrollToResults({
    scrollContainerRef,
    isLoading,
    hasResults: suggestions.length > 0,
    resultsElementId: 'beats-results',
    enabled: true,
  });

  const handleGenerate = () => {
    if (!isLoading) {
      onGenerate(prompt.trim());
    }
  };

  return (
    <div ref={scrollContainerRef} className="space-y-8">
      {/* Header */}
      <div className="flex items-center gap-4">
        <div className="p-2.5 rounded-2xl bg-violet-500/10 text-violet-500 border border-violet-500/20">
          <Music className="w-6 h-6" strokeWidth={1.5} />
        </div>
        <div>
          <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
            {t('sectionCreator.beats.title', 'Story Moments')}
          </h2>
          <p className="text-sm text-text-secondary font-light">
            {t('sectionCreator.beats.subtitle', 'Sculpt the structural rhythm of your folio')}
          </p>
        </div>
      </div>

      {/* Input Section */}
      <CommandInput
        value={prompt}
        onChange={setPrompt}
        onSubmit={handleGenerate}
        placeholder={t(
          'sectionCreator.beats.placeholder',
          'E.g., "The protagonist discovers a hidden clue that changes everything..."'
        )}
        isLoading={isLoading}
        isDisabled={false}
        useCase="generate-beats"
        title={t('sectionCreator.beats.promptLabel', 'Creative Direction')}
        promptRequired={false}
      />

      {/* Results Section */}
      {suggestions.length > 0 && (
        <div id="beats-results" className="space-y-6">
          <h3 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted flex items-center gap-3 pl-2">
            <Wand2 className="w-4 h-4" />
            {t('sectionCreator.beats.resultsTitle', 'Synthesized Moments')}
          </h3>

          <div className="grid gap-4">
            {suggestions.map((suggestion, index) => {
              const isSelected = selectedBeat?.id === suggestion.id;
              const pinned = isPinned(suggestion.id);

              return (
                <div
                  key={suggestion.id}
                  onClick={() => onSelectBeat(suggestion)}
                  className={cn(
                    'relative group cursor-pointer',
                    'p-6 rounded-3xl border transition-all duration-500',
                    isSelected
                      ? 'border-violet-500/30 bg-violet-500/5 dark:bg-violet-500/10 shadow-xl'
                      : 'border-border/40 bg-panel hover:border-violet-500/30 shadow-sm hover:shadow-lg'
                  )}
                >
                  {/* Left accent bar - appears on hover or selection */}
                  <div
                    className={cn(
                      'absolute left-0 top-0 bottom-0 w-1 bg-violet-500 rounded-l-3xl transition-opacity duration-500',
                      isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    )}
                  />

                  {/* Pin Button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onTogglePin(suggestion.id);
                    }}
                    className={cn(
                      'absolute top-4 left-4 z-20 p-1.5 rounded-full border transition-all duration-300',
                      pinned
                        ? 'bg-violet-500/20 border-violet-500/50 text-violet-500'
                        : 'bg-highlight border-border text-text-muted hover:text-text-primary'
                    )}
                  >
                    <Pin
                      className="w-4 h-4"
                      strokeWidth={pinned ? 2.5 : 1.5}
                    />
                  </button>

                  {/* Content */}
                  <div className="relative z-10 pl-10">
                    {/* Title and Selection */}
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <h4 className="text-xl font-serif font-bold text-text-primary flex-1">
                        {t('sectionCreator.beats.beatNumber', 'Beat {{number}}', { number: index + 1 })}
                      </h4>
                      {isSelected && (
                        <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                          <Check className="w-3.5 h-3.5 text-emerald-500" strokeWidth={3} />
                          <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-500">
                            {t('common.selected', 'Selected')}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Description */}
                    <p className="text-base text-text-secondary font-light leading-relaxed mb-6 italic">
                      {suggestion.description}
                    </p>

                    {/* Beat Details */}
                    <div className="space-y-4 text-sm">
                      {/* Goal */}
                      {suggestion.beat.goal && (
                        <div className="flex gap-3">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-violet-500 w-20 shrink-0 pt-1">
                            {t('sectionCreator.beats.goal', 'Objective')}:
                          </span>
                          <span className="text-text-primary font-light">
                            {suggestion.beat.goal}
                          </span>
                        </div>
                      )}

                      {/* Conflict */}
                      {suggestion.beat.conflict && (
                        <div className="flex gap-3">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-violet-500 w-20 shrink-0 pt-1">
                            {t('sectionCreator.beats.conflict', 'Resistance')}:
                          </span>
                          <span className="text-text-primary font-light">
                            {suggestion.beat.conflict}
                          </span>
                        </div>
                      )}

                      {/* Turn */}
                      {suggestion.beat.turn && (
                        <div className="flex gap-3">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-violet-500 w-20 shrink-0 pt-1">
                            {t('sectionCreator.beats.turn', 'Pivot')}:
                          </span>
                          <span className="text-text-primary font-light">
                            {suggestion.beat.turn}
                          </span>
                        </div>
                      )}

                      {/* Content Bullets */}
                      {suggestion.beat.contentBullets && suggestion.beat.contentBullets.length > 0 && (
                        <div className="pt-2">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-text-muted block mb-3 pl-2 border-l-2 border-border/40">
                            {t('sectionCreator.beats.keyMoments', 'Sequence of Events')}:
                          </span>
                          <ul className="space-y-2 pl-6">
                            {suggestion.beat.contentBullets.map((bullet, idx) => (
                              <li key={idx} className="text-text-secondary font-light list-disc marker:text-violet-500">
                                {bullet}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Optional Fields */}
                      <div className="flex flex-wrap gap-2 pt-4">
                        {suggestion.beat.location && (
                          <div className="text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full bg-highlight border border-border text-text-muted">
                            <span className="opacity-60 mr-1">{t('sectionCreator.beats.location', 'Site')}:</span>
                            <span className="text-text-secondary">{suggestion.beat.location}</span>
                          </div>
                        )}
                        {suggestion.beat.characters && suggestion.beat.characters.length > 0 && (
                          <div className="text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full bg-highlight border border-border text-text-muted">
                            <span className="opacity-60 mr-1">{t('sectionCreator.beats.characters', 'Folks')}:</span>
                            <span className="text-text-secondary">{suggestion.beat.characters.join(', ')}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Loading State */}
      {isLoading && (
        <div className="flex items-center justify-center py-16">
          <div className="flex items-center gap-4 text-violet-500">
            <Loader2 className="w-8 h-8 animate-spin" />
            <span className="text-xs font-bold tracking-[0.2em] uppercase">
              {t('sectionCreator.beats.generating', 'Synthesizing Moments...')}
            </span>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && suggestions.length === 0 && (
        <div className="text-center py-24 px-6 border-2 border-dashed border-border/20 rounded-3xl bg-highlight/30">
          <Music className="w-16 h-16 text-text-muted mx-auto mb-6 opacity-20" strokeWidth={1} />
          <p className="text-text-secondary font-light italic">
            {t('sectionCreator.beats.emptyState', 'Provide artistic guidance above to define this folio’s rhythm.')}
          </p>
        </div>
      )}
    </div>
  );
}

export default BeatsStep;
