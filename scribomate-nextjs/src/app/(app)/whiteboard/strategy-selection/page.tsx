'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { MessageSquare, Network, Lightbulb, Loader2, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ScreenLayout } from '@/components/layout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { HeroSelectionCard, StepProgressIndicator } from '@/components/shared';
import { AgeGroupSelector } from '@/components/shared/AgeGroupSelector';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useBookFromUrl } from '@/lib/hooks/useBookFromUrl';
import { CREATOR_FLOW_STEP_INDICES, useCreatorFlowSteps } from '@/lib/constants/creatorFlow.constants';
import { BookType } from '@/shared/config/book-types.config';
import type { TargetAgeGroup } from '@/shared/config/target-age-group.config';
import { logger } from '@/lib/logging';

type WhiteboardStrategy = 'dialog' | 'decomposition' | 'wild_ideas';

const WB_THEMES: Record<WhiteboardStrategy, { accent: string; tint: string; icon: LucideIcon }> = {
  dialog: {
    accent: '#8b5cf6',
    tint: 'rgba(139, 92, 246, 0.10)',
    icon: MessageSquare,
  },
  decomposition: {
    accent: '#0e7490',
    tint: 'rgba(6, 182, 212, 0.12)',
    icon: Network,
  },
  wild_ideas: {
    accent: '#ff8c42',
    tint: 'rgba(255, 140, 66, 0.14)',
    icon: Lightbulb,
  },
};

/**
 * WhiteboardStrategySelectionScreen (Phase 0)
 *
 * Strategy selection screen for whiteboard entry modes.
 * Three modes: Dialog · "Inspiration aus Vorbild" (inspiration from a model, decomposition) ·
 * "Verrückte Ideen" (crazy ideas, wild_ideas)
 * Layout: Authors-Workspace style — landscape hero tiles stacked.
 */
function WhiteboardStrategyContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const steps = useCreatorFlowSteps();
  const { saveSession, updateSession } = useWhiteboardSession();
  const { data: bookData, updateData } = useScribomateBookStorage();
  const { bookId } = useBookFromUrl({ required: true, redirectTo: '/' });
  const [selectedStrategy, setSelectedStrategy] = useState<WhiteboardStrategy | null>(null);

  const bookType = bookData?.book?.bookType;
  const isChildrensBook = bookType === BookType.ChildrensBook;
  const selectedAgeGroup = (bookData?.book?.targetAgeGroup as TargetAgeGroup | undefined) ?? null;
  const strategyDisabled = isChildrensBook && !selectedAgeGroup;

  const handleAgeGroupSelect = async (group: TargetAgeGroup) => {
    await updateData((prev) => ({
      ...prev,
      book: { ...(prev.book ?? {}), targetAgeGroup: group },
    }));
  };

  useEffect(() => {
    setSelectedStrategy(null);
  }, []);

  const handleSelectStrategy = async (strategy: WhiteboardStrategy) => {
    setSelectedStrategy(strategy);

    try {
      await updateSession((prev) => ({
        ...prev,
        entryStrategy: strategy,
        currentPhase: 'phase1',
      }));

      await saveSession();

      if (strategy === 'dialog') {
        router.push(`/whiteboard/conversation?bookId=${bookId}`);
      } else if (strategy === 'decomposition') {
        router.push(`/whiteboard/decomposition?bookId=${bookId}`);
      } else if (strategy === 'wild_ideas') {
        router.push(`/whiteboard/wild-ideas?bookId=${bookId}`);
      } else {
        router.push(`/whiteboard/conversation?bookId=${bookId}`);
      }
    } catch (error) {
      logger.error('Error selecting strategy', { context: 'StrategySelection', error: String(error) });
      setSelectedStrategy(null);
    }
  };

  const accentTextColor = 'var(--color-violet-ink)';

  const strategies: Array<{
    key: WhiteboardStrategy;
    title: string;
    blurb: string;
    features: string[];
    badge?: string;
  }> = [
    {
      key: 'dialog',
      title: t('whiteboard.phase0.dialog.title', 'Dialog'),
      blurb: t('whiteboard.phase0.dialog.desc', 'Beim Brainstorming die Idee Frage für Frage schärfen.'),
      badge: t('whiteboard.phase0.dialog.badge', 'EMPFOHLEN'),
      features: [
        t('whiteboard.phase0.dialog.feature1', 'Konversation'),
        t('whiteboard.phase0.dialog.feature2', 'iterativ'),
      ],
    },
    {
      key: 'decomposition',
      title: t('whiteboard.phase0.decomposition.title', 'Inspiration aus Vorbild'),
      blurb: t('whiteboard.phase0.decomposition.desc', 'DNA bestehender Geschichten extrahieren — Setting, Figuren, Stimme.'),
      features: [
        t('whiteboard.phase0.decomposition.feature1', 'Analyse'),
        t('whiteboard.phase0.decomposition.feature2', '8 Aspekte'),
        t('whiteboard.phase0.decomposition.feature3', 'aus Vorlage'),
      ],
    },
    {
      key: 'wild_ideas',
      title: t('whiteboard.phase0.wildideas.title', 'Verrückte Ideen'),
      blurb: t('whiteboard.phase0.wildideas.desc', 'Sechs wilde Ideen auf einmal — such dir die schönste aus.'),
      features: [
        t('whiteboard.phase0.wildideas.feature1', 'Sechs Ideen'),
        t('whiteboard.phase0.wildideas.feature2', 'mutig'),
        t('whiteboard.phase0.wildideas.feature3', 'überraschend'),
      ],
    },
  ];

  return (
    <ScreenLayout withFooter={false} scrollable>
      <div className="relative z-10 min-h-full bg-paper-pattern">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5">
          <StepProgressIndicator
            steps={steps}
            currentStep={CREATOR_FLOW_STEP_INDICES.STRATEGY_SELECTION}
          />

          {/* Header */}
          <div className="mt-5 mb-5">
            <h1 className="font-serif font-medium text-3xl sm:text-4xl leading-tight tracking-tight text-text-primary">
              {t('whiteboard.phase0.title', 'Drei Wege ins')}{' '}
              <span className="italic" style={{ color: accentTextColor }}>
                {t('whiteboard.phase0.accent', 'Brainstorming.')}
              </span>
            </h1>
            <p className="mt-2 font-serif italic text-sm sm:text-base leading-relaxed text-text-secondary max-w-md">
              {t('whiteboard.phase0.subtitle', 'Im Dialog schärfen, an einem Vorbild lernen, oder dich überraschen lassen.')}
            </p>
          </div>

          {/* Age Group Selector (children's books only) */}
          {isChildrensBook && (
            <div className="mb-4">
              <AgeGroupSelector
                selected={selectedAgeGroup}
                onSelect={handleAgeGroupSelect}
                variant="warm"
              />
            </div>
          )}

          {/* Hero tiles — landscape, stacked */}
          <div
            className={cn(
              'flex flex-col gap-3',
              strategyDisabled && 'opacity-50 pointer-events-none'
            )}
          >
            {strategies.map((strategy) => {
              const theme = WB_THEMES[strategy.key];
              return (
                <HeroSelectionCard
                  key={strategy.key}
                  title={strategy.title}
                  blurb={strategy.blurb}
                  icon={theme.icon}
                  features={strategy.features}
                  accentColor={theme.accent}
                  tintColor={theme.tint}
                  badge={strategy.badge}
                  variant="landscape"
                  onPress={() => handleSelectStrategy(strategy.key)}
                  isLoading={selectedStrategy === strategy.key}
                />
              );
            })}
          </div>

          {strategyDisabled && (
            <p className="text-center text-sm text-text-muted mt-4">
              {t('whiteboard.phase0.ageGroup.hint', 'Bitte wähle zuerst eine Altersgruppe')}
            </p>
          )}
        </div>
      </div>
    </ScreenLayout>
  );
}

function LoadingFallback() {
  return (
    <ScreenLayout>
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-violet-500" />
      </div>
    </ScreenLayout>
  );
}

export default function WhiteboardStrategyPage() {
  return (
    <OfflineGate>
      <Suspense fallback={<LoadingFallback />}>
        <WhiteboardStrategyContent />
      </Suspense>
    </OfflineGate>
  );
}
