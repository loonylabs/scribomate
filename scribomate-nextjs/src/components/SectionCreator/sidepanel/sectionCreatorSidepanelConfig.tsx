/**
 * SectionCreator Sidepanel Configuration Factory
 *
 * Creates the configuration for UnifiedSidepanel to render section creator content.
 * Uses the 'custom' render strategy for visualization and export & publishing tabs.
 *
 * Pattern matches the BookCreator sidepanelConfig.tsx
 */

import React from 'react';
import { Wand2, FileOutput } from 'lucide-react';
import type { SidepanelConfig, SidepanelBehaviors } from '@/components/layout/UnifiedSidepanel/types';
import { VisualizationContent, VisualizationContentProps } from './VisualizationContent';
import { ExportStudio } from '@/components/shared/ExportStudio';

/**
 * Props passed to the config factory for visualization tab
 */
export interface SectionCreatorVisualizationProps extends VisualizationContentProps {}

/**
 * Props passed to the config factory for export & publishing tab
 */
export interface SectionCreatorExportPublishingProps {
  bookId?: string;
}

/**
 * Combined props for the sidepanel config factory
 */
export interface SectionCreatorSidepanelConfigProps {
  visualization: SectionCreatorVisualizationProps;
  exportPublishing: SectionCreatorExportPublishingProps;
}

/**
 * Data structure passed to UnifiedSidepanel
 */
export interface SectionCreatorSidepanelData {
  visualization: SectionCreatorVisualizationProps;
  exportPublishing: SectionCreatorExportPublishingProps;
}

/**
 * Creates the sidepanel configuration for section creator
 *
 * @returns SidepanelConfig for UnifiedSidepanel
 */
export function createSectionCreatorSidepanelConfig(): SidepanelConfig {
  return {
    tabs: {
      visualization: {
        icon: Wand2,
        labelKey: 'sectionCreator.tabs.wizard',
        defaultLabel: 'Wizard',
      },
      exportPublishing: {
        icon: FileOutput,
        labelKey: 'sectionCreator.tabs.exportPublishing',
        defaultLabel: 'Export & Publishing',
        hideTabsOnMobile: true,
      },
    },
    defaultTab: 'visualization',
    tabStyling: {
      fullWidth: true,
      borderThickness: 4,
      useGradientText: true,
    },
    panels: {
      visualization: {
        renderStrategy: 'custom',
        customRenderer: ({ data }) => {
          const props = data as SectionCreatorVisualizationProps;
          return <VisualizationContent {...props} />;
        },
      },
      exportPublishing: {
        renderStrategy: 'custom',
        customRenderer: ({ data }) => {
          const props = data as SectionCreatorExportPublishingProps;
          if (!props?.bookId) {
            return null;
          }
          return <ExportStudio bookId={props.bookId} enableIllustrations={true} />;
        },
      },
    },
  };
}

/**
 * Creates the data object for UnifiedSidepanel
 *
 * @param props - Props for visualization and export & publishing tabs
 * @returns Data object keyed by tab name
 */
export function createSectionCreatorSidepanelData(
  props: SectionCreatorSidepanelConfigProps
): SectionCreatorSidepanelData {
  return {
    visualization: props.visualization,
    exportPublishing: props.exportPublishing,
  };
}

/**
 * Creates behaviors for the section creator sidepanel
 * Can be extended for tab change tracking, analytics, etc.
 */
export function createSectionCreatorSidepanelBehaviors(
  options?: {
    onTabChange?: (tab: string) => void;
  }
): SidepanelBehaviors {
  return {
    onTabChange: options?.onTabChange,
  };
}
