// src/components/SeriesManager/seriesManagerSidepanelConfig.tsx
/**
 * Sidepanel configuration factory for the Series Manager page.
 * Uses 'custom' render strategy with a single "Overview" tab.
 */

import React from 'react';
import { Library } from 'lucide-react';
import type { SidepanelConfig } from '@/components/layout/UnifiedSidepanel/types';
import { SeriesManagerSidepanelContent } from './SeriesManagerSidepanelContent';
import type { Series, SeriesEpisode } from '@/types/series.types';

export interface SeriesManagerSidepanelData {
  overview: {
    series: Series | null;
    episodes: SeriesEpisode[];
    currentStep: string;
    onStepChange: (step: string) => void;
  };
}

export function createSeriesManagerSidepanelConfig(): SidepanelConfig {
  return {
    tabs: {
      overview: {
        icon: Library,
        labelKey: 'seriesManager.sidepanel.overview',
        defaultLabel: 'Overview',
      },
    },
    defaultTab: 'overview',
    tabStyling: {
      fullWidth: true,
      borderThickness: 4,
      useGradientText: true,
    },
    panels: {
      overview: {
        renderStrategy: 'custom',
        customRenderer: ({ data }) => {
          const props = data as SeriesManagerSidepanelData['overview'];
          if (!props.series) return null;
          return (
            <SeriesManagerSidepanelContent
              series={props.series}
              episodes={props.episodes}
              currentStep={props.currentStep}
              onStepChange={props.onStepChange}
            />
          );
        },
      },
    },
  };
}

export function createSeriesManagerSidepanelData(
  series: Series | null,
  episodes: SeriesEpisode[],
  currentStep: string,
  onStepChange: (step: string) => void
): SeriesManagerSidepanelData {
  return {
    overview: {
      series,
      episodes,
      currentStep,
      onStepChange,
    },
  };
}
