/**
 * useWhiteboardSeriesContext
 *
 * Detects and loads series context for whiteboard sessions.
 * When a whiteboard session has series context (stored in session.context.seriesContext),
 * this hook provides the structured data for system prompt enrichment.
 *
 * Series context flows:
 * 1. Series Manager passes seriesId + episodeId as URL query params
 * 2. Whiteboard entry page reads params and stores context in session
 * 3. Conversation + extraction pages read from session.context.seriesContext
 */

import { useMemo } from 'react';
import { useWhiteboardSession } from '@/lib/contexts/WhiteboardSessionContext';
import type { SeriesData, EpisodeStatus } from '@/types/series.types';
import type { Character } from '@/shared/utils/FlatFormatter/presets/types/EntityTypes';

/**
 * Serializable series context stored in WhiteboardContext.
 * This is sent to the API and used in system prompt enrichment.
 */
export interface WhiteboardSeriesContextData {
  seriesId: string;
  seriesTitle: string;
  seriesData: SeriesData;
  episodeId?: string;
  episodeTitle?: string;
  episodeDescription?: string;
  characters?: Character[];
  otherEpisodes?: Array<{
    title: string;
    description: string;
    episodeNumber: number;
    status: EpisodeStatus;
    bookSummary?: string;
  }>;
}

export interface UseWhiteboardSeriesContextReturn {
  isSeriesBound: boolean;
  seriesContext: WhiteboardSeriesContextData | null;
}

/**
 * Reads series context from the whiteboard session.
 * The context is set by the whiteboard entry page when navigating from Series Manager.
 */
export function useWhiteboardSeriesContext(): UseWhiteboardSeriesContextReturn {
  const { session } = useWhiteboardSession();

  const seriesContext = useMemo<WhiteboardSeriesContextData | null>(() => {
    const ctx = session?.context?.seriesContext as WhiteboardSeriesContextData | undefined;
    if (ctx?.seriesId) return ctx;
    return null;
  }, [session?.context?.seriesContext]);

  return {
    isSeriesBound: !!seriesContext,
    seriesContext,
  };
}

/**
 * Helper: determines which prompts to extract for series-bound sessions.
 *
 * Series-level entities (genre, audience, narrative, style) are skipped for Episode 2+.
 * WorldLore is only extracted for Episode 1 (standalone or new series).
 * Setting is now episode-specific (extracted for all episodes).
 *
 * @since WorldLore - Setting moved to episode level, WorldLore added
 */
export interface ExtractionConfig {
  extractGenre: boolean;
  extractWorldLore: boolean;
  extractSetting: boolean;
  extractAudience: boolean;
  extractNarrative: boolean;
  extractStyle: boolean;
  extractPlot: boolean;
  extractSections: boolean;
  extractCharacters: boolean;
}

export function getExtractionConfig(isSeriesBound: boolean): ExtractionConfig {
  if (isSeriesBound) {
    // Episode 2+ in a series: skip series-level entities, but extract episode-specific ones
    return {
      extractGenre: false,       // Series-level (already defined)
      extractWorldLore: false,   // World-level (already defined in Episode 1)
      extractSetting: true,      // Episode-specific (can vary per episode)
      extractAudience: false,    // Series-level (already defined)
      extractNarrative: false,   // Series-level (already defined)
      extractStyle: false,       // Series-level (already defined)
      extractPlot: true,         // Episode-specific
      extractSections: true,     // Episode-specific
      extractCharacters: true,   // Episode-specific (may include recurring characters)
    };
  }
  // Episode 1 or standalone book: extract everything
  return {
    extractGenre: true,
    extractWorldLore: true,
    extractSetting: true,
    extractAudience: true,
    extractNarrative: true,
    extractStyle: true,
    extractPlot: true,
    extractSections: true,
    extractCharacters: true,
  };
}
