/**
 * BookCreator Sidepanel Configuration Factory
 *
 * Creates the configuration for UnifiedSidepanel to render book creator content.
 * Uses the 'custom' render strategy for visualization and book management tabs.
 *
 * Pattern matches the old React Native frontend's sidepanelConfig.tsx
 */

import React from 'react';
import { Wand2, Library } from 'lucide-react';
import type { SidepanelConfig, SidepanelBehaviors } from '@/components/layout/UnifiedSidepanel/types';
import { VisualizationContent, VisualizationContentProps } from './VisualizationContent';
import { BookManagementContent, BookManagementContentProps } from './BookManagementContent';

/**
 * Props passed to the config factory for visualization tab
 */
export interface BookCreatorVisualizationProps extends VisualizationContentProps {}

/**
 * Props passed to the config factory for book management tab
 */
export interface BookCreatorBookManagementProps extends BookManagementContentProps {}

/**
 * Combined props for the sidepanel config factory
 */
export interface BookCreatorSidepanelConfigProps {
  visualization: BookCreatorVisualizationProps;
  bookManagement: BookCreatorBookManagementProps;
}

/**
 * Data structure passed to UnifiedSidepanel
 */
export interface BookCreatorSidepanelData {
  visualization: BookCreatorVisualizationProps;
  bookManagement: BookCreatorBookManagementProps;
}

/**
 * Creates the sidepanel configuration for book creator
 *
 * @returns SidepanelConfig for UnifiedSidepanel
 */
export function createBookCreatorSidepanelConfig(): SidepanelConfig {
  return {
    tabs: {
      visualization: {
        icon: Wand2,
        labelKey: 'bookSummary.tabs.wizard',
        defaultLabel: 'Wizard',
      },
      bookManagement: {
        icon: Library,
        labelKey: 'bookSummary.tabs.bookManagement',
        defaultLabel: 'Book Management',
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
          const props = data as BookCreatorVisualizationProps;
          return <VisualizationContent {...props} />;
        },
      },
      bookManagement: {
        renderStrategy: 'custom',
        customRenderer: ({ data }) => {
          const props = data as BookCreatorBookManagementProps;
          return <BookManagementContent {...props} />;
        },
      },
    },
  };
}

/**
 * Creates the data object for UnifiedSidepanel
 *
 * @param props - Props for visualization and book management tabs
 * @returns Data object keyed by tab name
 */
export function createBookCreatorSidepanelData(
  props: BookCreatorSidepanelConfigProps
): BookCreatorSidepanelData {
  return {
    visualization: props.visualization,
    bookManagement: props.bookManagement,
  };
}

/**
 * Creates behaviors for the book creator sidepanel
 * Can be extended for tab change tracking, analytics, etc.
 */
export function createBookCreatorSidepanelBehaviors(
  options?: {
    onTabChange?: (tab: string) => void;
  }
): SidepanelBehaviors {
  return {
    onTabChange: options?.onTabChange,
  };
}
