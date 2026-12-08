/**
 * Mira-Cards Reader — sidepanel configuration factory
 *
 * Forked from the deleted createStorySparkReaderSidepanelConfig
 * (commit 3d456bf97). Identical Info+Export two-tab layout, just with
 * the MiraReaderInfoTab as Info-tab body.
 */

import React from 'react';
import { Sparkles, Download } from 'lucide-react';
import type { SidepanelConfig } from '@/components/layout/UnifiedSidepanel/types';
import { ExportStudio } from '@/components/shared/ExportStudio';
import { MiraReaderInfoTab } from './MiraReaderInfoTab';
import type { StoryReaderViewModel } from '@/components/shared/StoryReader/StoryReader.types';

export interface MiraReaderSidepanelData {
  info: {
    viewModel: StoryReaderViewModel;
    bookMeta: Record<string, unknown> | null;
    locale: 'de' | 'en';
  };
  export: {
    bookId: string;
  };
}

export function createMiraReaderSidepanelConfig(): SidepanelConfig {
  return {
    tabs: {
      info: {
        icon: Sparkles,
        labelKey: 'storyReader.tabs.info',
        defaultLabel: 'Info',
      },
      export: {
        icon: Download,
        labelKey: 'storyReader.tabs.export',
        defaultLabel: 'Export',
        hideTabsOnMobile: true,
      },
    },
    defaultTab: 'info',
    tabStyling: {
      fullWidth: true,
      borderThickness: 4,
      useGradientText: true,
    },
    panels: {
      info: {
        renderStrategy: 'custom',
        customRenderer: ({ data }) => {
          const d = data as MiraReaderSidepanelData['info'] | undefined;
          if (!d) return null;
          return (
            <MiraReaderInfoTab
              viewModel={d.viewModel}
              bookMeta={d.bookMeta}
              locale={d.locale}
            />
          );
        },
      },
      export: {
        renderStrategy: 'custom',
        customRenderer: ({ data }) => {
          const d = data as MiraReaderSidepanelData['export'] | undefined;
          if (!d?.bookId) return null;
          return <ExportStudio bookId={d.bookId} enableIllustrations={true} />;
        },
      },
    },
  };
}

export function createMiraReaderSidepanelData(args: {
  viewModel: StoryReaderViewModel;
  bookMeta: Record<string, unknown> | null;
  locale: 'de' | 'en';
}): MiraReaderSidepanelData {
  return {
    info: {
      viewModel: args.viewModel,
      bookMeta: args.bookMeta,
      locale: args.locale,
    },
    export: {
      bookId: args.viewModel.bookId,
    },
  };
}
