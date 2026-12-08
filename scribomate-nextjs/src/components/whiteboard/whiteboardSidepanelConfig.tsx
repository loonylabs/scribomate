/**
 * Whiteboard Sidepanel Configuration Factory
 *
 * Creates the configuration for UnifiedSidepanel to render whiteboard content.
 * Supports two tabs:
 * - Context (Chat): Always visible — brainstorming + story-flow controls.
 *   When the story is complete, the tab also hosts the view-mode toggle that
 *   switches the page's left column between Reader (default) and Chat.
 * - Export: Only visible when whiteboardStory.status === 'complete'
 *
 * The Reader itself now lives in the page's LEFT column (when complete) — it
 * is no longer a sidepanel tab. The shared `<StoryReader />` is rendered
 * directly by the conversation page, normalized via the same
 * `normalizeWhiteboardStory` helper as before.
 */

import React from 'react';
import { Lightbulb, Download } from 'lucide-react';
import type { SidepanelConfig, SidepanelBehaviors } from '@/components/layout/UnifiedSidepanel/types';
import { WhiteboardSidepanelContent, WhiteboardSidepanelContentProps } from './WhiteboardSidepanelContent';
import { ExportStudio } from '@/components/shared/ExportStudio';
import type {
  WhiteboardStoryConcept,
  GeneratedWhiteboardSection,
} from '@/shared/types/whiteboard-story.types';

/**
 * Extended props for sidepanel config factory.
 */
export interface WhiteboardSidepanelConfigProps extends WhiteboardSidepanelContentProps {
  storyTabData?: {
    concept: WhiteboardStoryConcept;
    sections: GeneratedWhiteboardSection[];
    bookId?: string;
  };
}

/**
 * Data structure passed to UnifiedSidepanel
 */
export interface WhiteboardSidepanelData {
  context: WhiteboardSidepanelContentProps;
  export?: {
    bookId?: string;
  };
}

function hasCompleteStory(props: WhiteboardSidepanelConfigProps): boolean {
  return (
    props.whiteboardStory?.status === 'complete' &&
    !!props.storyTabData?.concept &&
    (props.storyTabData?.sections?.length ?? 0) > 0
  );
}

/**
 * Creates the sidepanel configuration for whiteboard
 */
export function createWhiteboardSidepanelConfig(
  props: WhiteboardSidepanelConfigProps,
): SidepanelConfig {
  const hasStoryData = hasCompleteStory(props);

  const tabs: SidepanelConfig['tabs'] = {
    context: {
      icon: Lightbulb,
      labelKey: 'whiteboard.tabs.context',
      defaultLabel: 'Chat',
    },
  };

  if (hasStoryData) {
    tabs.export = {
      icon: Download,
      labelKey: 'whiteboard.tabs.export',
      defaultLabel: 'Export',
      hideTabsOnMobile: true,
    };
  }

  const panels: SidepanelConfig['panels'] = {
    context: {
      renderStrategy: 'custom',
      customRenderer: ({ data }) => {
        const contentProps = data as WhiteboardSidepanelContentProps;
        return <WhiteboardSidepanelContent {...contentProps} />;
      },
    },
  };

  if (hasStoryData) {
    panels.export = {
      renderStrategy: 'custom',
      customRenderer: ({ data }) => {
        const exportData = data as WhiteboardSidepanelData['export'];
        if (!exportData?.bookId) {
          return null;
        }
        return <ExportStudio bookId={exportData.bookId} enableIllustrations={true} />;
      },
    };
  }

  return {
    tabs,
    defaultTab: 'context',
    tabStyling: {
      fullWidth: true,
      borderThickness: 4,
      useGradientText: true,
    },
    panels,
  };
}

/**
 * Creates the data object for UnifiedSidepanel.
 */
export function createWhiteboardSidepanelData(
  props: WhiteboardSidepanelConfigProps,
): WhiteboardSidepanelData {
  const hasStoryData = hasCompleteStory(props);

  const data: WhiteboardSidepanelData = {
    context: props,
  };

  if (hasStoryData && props.storyTabData?.bookId) {
    data.export = {
      bookId: props.storyTabData.bookId,
    };
  }

  return data;
}

/**
 * Creates behaviors for the whiteboard sidepanel
 */
export function createWhiteboardSidepanelBehaviors(
  options?: { onTabChange?: (tab: string) => void },
): SidepanelBehaviors {
  return {
    onTabChange: options?.onTabChange,
  };
}
