'use client';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, Loader2, Wand2, Users, MapPin, Clock, TrendingUp, Heart, AlertCircle, CheckCircle, Info, FileText, List } from 'lucide-react';
import { Button } from '@/components/design-system';
import { cn } from '@/lib/utils';
import { ModelSelectorButton } from '@/components/shared/ModelSelectorButton';
import type { SectionSummary, SectionDraft } from '@/types/ScribomateBookData';

interface SummaryStepProps {
  summary: SectionSummary | undefined;
  refinedContent: SectionDraft | undefined;
  onGenerateSummary: () => void;
  onCompleteSection: () => void;
  isLoading: boolean;
}

export const SummaryStep: React.FC<SummaryStepProps> = ({
  summary,
  refinedContent,
  onGenerateSummary,
  onCompleteSection,
  isLoading,
}) => {
  const { t } = useTranslation();

  const renderSummaryField = (
    icon: React.ReactNode,
    label: string,
    value: string | string[] | undefined,
    emptyText: string = 'Not specified'
  ) => {
    if (!value || (Array.isArray(value) && value.length === 0)) {
      return null;
    }

    return (
      <div className="space-y-3">
        <div className="flex items-center gap-3 text-xs font-bold tracking-[0.2em] uppercase text-text-muted">
          <div className="text-violet-500">{icon}</div>
          <span>{label}</span>
        </div>
        <div className="pl-8 text-base text-text-primary font-light leading-relaxed">
          {Array.isArray(value) ? (
            <ul className="space-y-2">
              {value.map((item, index) => (
                <li key={index} className="flex items-start gap-3">
                  <div className="w-1 h-1 rounded-full bg-border mt-2 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>{value}</p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* Header Section */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="p-2.5 rounded-2xl bg-violet-500/10 text-violet-500 border border-violet-500/20">
            <BookOpen className="w-6 h-6" strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="text-2xl font-serif font-bold text-text-primary tracking-tight">
              {t('sectionCreator.steps.summary', 'Folio Synthesis')}
            </h2>
            <p className="text-sm text-text-secondary font-light">
              {t('sectionCreator.steps.summaryDescription', 'Structural condensation of your manuscript folio')}
            </p>
          </div>
        </div>
        <ModelSelectorButton useCase="generate-summary" variant="header" />
      </div>

      {/* Content Preview */}
      {refinedContent && (
        <div className="p-8 rounded-3xl bg-violet-500/5 border border-border/40 shadow-xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/5 blur-3xl rounded-full" />
          <div className="flex items-center gap-4 relative z-10">
            <div className="p-2.5 rounded-xl bg-highlight border border-border text-emerald-500">
              <CheckCircle className="w-6 h-6" strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-xl font-serif font-bold text-text-primary tracking-tight">
                {refinedContent.title}
              </h3>
              <p className="text-xs font-bold tracking-widest uppercase text-text-muted mt-1">
                {refinedContent.content.length} characters of manuscript
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Generate Summary Button */}
      {!summary && (
        <div className="py-12 text-center rounded-3xl bg-highlight border border-border/40 shadow-xl">
          <Button
            variant="cta"
            size="xl"
            uppercase
            onClick={onGenerateSummary}
            disabled={isLoading || !refinedContent}
            isLoading={isLoading}
            className="rounded-2xl mx-auto"
          >
            {!isLoading && <Wand2 className="w-5 h-5" strokeWidth={2} />}
            {isLoading
              ? t('sectionCreator.floatingMenu.generating', 'Synthesizing...')
              : t('sectionCreator.actions.generateSummary', 'Generate Synthesis')}
          </Button>
          {!refinedContent && (
            <p className="text-[10px] font-bold tracking-widest text-text-muted uppercase mt-6">
              Finalize your manuscript to enable synthesis
            </p>
          )}
        </div>
      )}

      {/* Summary Display */}
      {summary && (
        <div className="space-y-10">
          <div className="rounded-[2.5rem] bg-panel p-10 border border-border/40 shadow-2xl space-y-12">
            {/* Page Title */}
            {summary.pageTitle && (
              <div className="pb-8 border-b border-border/40">
                <h3 className="text-3xl font-serif font-bold text-text-primary tracking-tight">
                  {summary.pageTitle}
                </h3>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
              {/* Characters */}
              {renderSummaryField(
                <Users className="w-4 h-4" />,
                t('sectionCreator.summary.characters'),
                summary.characters,
                'No characters'
              )}

              {/* Locations */}
              {renderSummaryField(
                <MapPin className="w-4 h-4" />,
                t('sectionCreator.summary.locations'),
                summary.locations,
                'No locations'
              )}
            </div>

            <div className="h-px bg-border/20 w-full" />

            {/* Timeframe */}
            {renderSummaryField(
              <Clock className="w-4 h-4" />,
              t('sectionCreator.summary.timeframe'),
              summary.timeframe,
              'No timeframe specified'
            )}

            {/* Plot Progression */}
            {renderSummaryField(
              <TrendingUp className="w-4 h-4" />,
              t('sectionCreator.summary.plotProgression'),
              summary.plotProgression,
              'No plot progression'
            )}

            {/* New Information */}
            {renderSummaryField(
              <Info className="w-4 h-4" />,
              t('sectionCreator.summary.newInformation'),
              summary.newInformation,
              'No new information'
            )}

            {/* ... other fields follow same pattern ... */}
          </div>

          {/* Finalize Action */}
          <div className="flex justify-center pt-8">
            <button
              onClick={onCompleteSection}
              className={cn(
                'px-12 py-6 rounded-full font-bold text-xs tracking-[0.3em] uppercase transition-all duration-500',
                'flex items-center gap-4 shadow-2xl',
                'bg-emerald-600 text-white hover:bg-emerald-700 hover:shadow-emerald-500/20 hover:scale-[1.05] active:scale-[0.95]'
              )}
            >
              <CheckCircle className="w-6 h-6" strokeWidth={2} />
              {t('sectionCreator.actions.completeSection', 'Finalize Folio')}
            </button>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!summary && !refinedContent && (
        <div className="text-center py-24 px-6 border-2 border-dashed border-border/20 rounded-[2.5rem] bg-highlight/30">
          <BookOpen className="w-16 h-16 text-text-muted mx-auto mb-6 opacity-20" strokeWidth={1} />
          <p className="text-text-secondary font-light italic">
            {t('sectionCreator.empty.noDraftSelected', 'Select and refine a draft to enable final synthesis.')}
          </p>
        </div>
      )}
    </div>
  );
};
