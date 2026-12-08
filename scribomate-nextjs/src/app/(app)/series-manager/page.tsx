'use client';

// src/app/series-manager/page.tsx
/**
 * Series Manager Page
 *
 * Dedicated page for managing a book series: DNA, episode ideas, episode list.
 * Uses TwoColumnLayout with:
 * - Left column: Step content (DNA / Ideas / Episodes)
 * - Right column (Sidepanel): Series overview with step navigation
 *
 * Entry: ?seriesId=uuid
 *
 * @since BS04 - Series Manager
 */

import React, { useEffect, useMemo, useState, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Library, Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { TwoColumnLayout } from '@/components/layout/TwoColumnLayout';
import { UnifiedPageBase } from '@/components/layout/UnifiedPageBase/UnifiedPageBase';
import { UnifiedSidepanel } from '@/components/layout/UnifiedSidepanel/UnifiedSidepanel';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useSeries } from '@/lib/contexts/SeriesContext';
import { useTwoColumnCollapse } from '@/components/layout/hooks/useTwoColumnCollapse';
import { SeriesDnaStep } from '@/components/SeriesManager/SeriesDnaStep';
import { SeriesIdeasStep } from '@/components/SeriesManager/SeriesIdeasStep';
import { SeriesEpisodesStep } from '@/components/SeriesManager/SeriesEpisodesStep';
import {
  createSeriesManagerSidepanelConfig,
  createSeriesManagerSidepanelData,
} from '@/components/SeriesManager/seriesManagerSidepanelConfig';
import type { SeriesManagerStep } from '@/lib/config/wizard/seriesManager.config';

function SeriesManagerPageContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const seriesId = searchParams.get('seriesId');
  const { isAuthenticated } = useAuth();

  const {
    currentSeries,
    isLoadingSeries,
    seriesError,
    episodes,
    loadSeriesById,
    setCurrentSeries,
  } = useSeries();

  const [currentStep, setCurrentStep] = useState<SeriesManagerStep>('dna');

  const {
    leftCollapsed,
    rightCollapsed,
    leftWidth,
    toggleLeft,
    toggleRight,
    handleResize,
    swapPanels,
  } = useTwoColumnCollapse({
    persistKey: 'seriesManager:columnWidth',
    defaultLeftWidth: 60,
  });

  // Load series when auth is ready
  useEffect(() => {
    if (!seriesId || !isAuthenticated) return;

    const loadData = async () => {
      const series = await loadSeriesById(seriesId);
      if (series) {
        setCurrentSeries(series);
      }
    };
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesId, isAuthenticated]);

  // Step change handler (passed to sidepanel)
  const handleStepChange = useCallback((step: string) => {
    setCurrentStep(step as SeriesManagerStep);
  }, []);

  // Sidepanel config (memoized)
  const sidepanelConfig = useMemo(() => createSeriesManagerSidepanelConfig(), []);
  const sidepanelData = useMemo(
    () => createSeriesManagerSidepanelData(currentSeries, episodes, currentStep, handleStepChange),
    [currentSeries, episodes, currentStep, handleStepChange]
  );

  // No seriesId in URL
  if (!seriesId) {
    return (
      <ScreenLayout withFooter={false} withHeader={false}>
        <div className="min-h-screen flex flex-col items-center justify-center bg-background">
          <p className="text-text-muted mb-4">{t('seriesManager.noSeriesSelected', 'No series selected')}</p>
          <button
            onClick={() => router.push('/')}
            className="text-accent-violet hover:underline"
          >
            {t('common.backToHome', 'Back to Home')}
          </button>
        </div>
      </ScreenLayout>
    );
  }

  // Error (check before loading to avoid infinite spinner on error)
  if (seriesError) {
    return (
      <ScreenLayout withFooter={false} withHeader={false}>
        <div className="min-h-screen flex flex-col items-center justify-center bg-background">
          <p className="text-red-500 mb-4">{seriesError}</p>
          <button
            onClick={() => router.push('/')}
            className="text-accent-violet hover:underline"
          >
            {t('common.backToHome', 'Back to Home')}
          </button>
        </div>
      </ScreenLayout>
    );
  }

  // Loading
  if (isLoadingSeries || !currentSeries) {
    return (
      <ScreenLayout withFooter={false} withHeader={false}>
        <div className="min-h-screen flex flex-col items-center justify-center bg-background">
          <Loader2 className="w-12 h-12 animate-spin text-accent-violet mb-6" />
          <p className="text-text-muted font-light tracking-widest uppercase text-xs">
            {t('seriesManager.loading', 'Loading series...')}
          </p>
        </div>
      </ScreenLayout>
    );
  }

  // Render step content
  const renderStepContent = () => {
    switch (currentStep) {
      case 'dna':
        return <SeriesDnaStep series={currentSeries} />;
      case 'ideas':
        return <SeriesIdeasStep series={currentSeries} episodes={episodes} />;
      case 'episodes':
        return <SeriesEpisodesStep series={currentSeries} episodes={episodes} />;
      default:
        return null;
    }
  };

  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <TwoColumnLayout
        floatingMenu={{
          text: currentSeries.title || t('seriesManager.title', 'Series Manager'),
        }}
        leftContent={
          <UnifiedPageBase
            isCollapsed={leftCollapsed}
            otherPanelCollapsed={rightCollapsed}
            width={leftWidth}
            onToggleCollapse={toggleLeft}
            panelSide="left"
            metadata={{ title: t('seriesManager.title', 'Series Manager') }}
            hideHeader={true}
          >
            <div className="p-6">
              {renderStepContent()}
            </div>
          </UnifiedPageBase>
        }
        rightContent={
          <UnifiedSidepanel
            config={sidepanelConfig}
            data={sidepanelData}
            isCollapsed={rightCollapsed}
            otherPanelCollapsed={leftCollapsed}
            width={100 - leftWidth}
            onToggleCollapse={toggleRight}
            hideHeader={true}
            variant="flush"
            hideTabsWhenSingle={true}
          />
        }
        externalCollapseState={{
          leftCollapsed,
          rightCollapsed,
          toggleLeft,
          toggleRight,
          handleResize,
          swapPanels,
        }}
      />
    </ScreenLayout>
  );
}

function LoadingFallback() {
  return (
    <ScreenLayout withFooter={false} withHeader={false}>
      <div className="min-h-screen flex flex-col items-center justify-center bg-background">
        <Loader2 className="w-12 h-12 animate-spin text-accent-violet mb-6" />
        <p className="text-text-muted font-light tracking-widest uppercase text-xs">
          Loading...
        </p>
      </div>
    </ScreenLayout>
  );
}

export default function SeriesManagerPage() {
  return (
    <OfflineGate>
      <Suspense fallback={<LoadingFallback />}>
        <SeriesManagerPageContent />
      </Suspense>
    </OfflineGate>
  );
}
