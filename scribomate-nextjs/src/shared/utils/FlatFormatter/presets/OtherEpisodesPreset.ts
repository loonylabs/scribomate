// src/shared/utils/FlatFormatter/presets/OtherEpisodesPreset.ts
/**
 * Preset for formatting other episodes in a series for LLM context injection.
 *
 * Used in Book Creator to provide context about other episodes in the same series,
 * enabling the AI to maintain consistency across episodes (similar to WorldLore).
 *
 * Pattern: Same as WorldLorePreset - BasePreset with preprocessEntity + formatForLLM
 *
 * @since Series Context Integration
 */
import { BasePreset, FormatConfig } from './BasePreset';
import { FormatConfigurator } from '@loonylabs/llm-middleware';
import type { EpisodeStatus } from '@/types/series.types';

/**
 * Simplified episode info for context injection.
 * Contains only what's needed for AI consistency checks.
 */
export interface OtherEpisodeContext {
  episodeNumber: number;
  title: string;
  description?: string;
  status: EpisodeStatus;
  /** 2-3 paragraph narrative summary of the episode */
  bookSummary?: string;
}

/**
 * Series context for Book Creator prompt injection.
 * Lighter than WhiteboardSeriesContextData - only what's needed for generation.
 */
export interface BookCreatorSeriesContext {
  seriesId: string;
  seriesTitle: string;
  /** Current episode number (1-based) */
  currentEpisodeNumber?: number;
  /** Main plot/theme of the series */
  mainPlot?: string;
  /** Other episodes with their summaries */
  otherEpisodes: OtherEpisodeContext[];
}

// Processed interface for LLM output
export interface ProcessedOtherEpisodes {
  [key: string]: string | number | boolean;
}

/**
 * Status labels for episode status display
 */
const STATUS_LABELS_DE: Record<EpisodeStatus, string> = {
  idea: 'Idee',
  in_progress: 'In Arbeit',
  completed: 'Abgeschlossen',
};

const STATUS_LABELS_EN: Record<EpisodeStatus, string> = {
  idea: 'Idea',
  in_progress: 'In Progress',
  completed: 'Completed',
};

export class OtherEpisodesPreset extends BasePreset<BookCreatorSeriesContext, ProcessedOtherEpisodes> {
  private locale: 'de' | 'en' = 'de';

  constructor() {
    super('OtherEpisodes');
  }

  /**
   * Set locale for status labels
   */
  setLocale(locale: 'de' | 'en'): this {
    this.locale = locale;
    return this;
  }

  protected createDefaultFormat(): FormatConfig {
    return new FormatConfigurator()
      .withFormat('sections')
      .withKeyValueSeparator(': ')
      .ignoreEmptyValues(true)
      .build();
  }

  protected preprocessEntity(seriesContext: BookCreatorSeriesContext): ProcessedOtherEpisodes {
    const result: ProcessedOtherEpisodes = {};
    const { otherEpisodes, seriesTitle, mainPlot, currentEpisodeNumber } = seriesContext;

    // Series info header
    if (seriesTitle) {
      result['Serie'] = seriesTitle;
    }

    if (currentEpisodeNumber) {
      result['Aktuelle Episode'] = `Episode ${currentEpisodeNumber}`;
    }

    if (mainPlot) {
      result['Serien-Thema'] = mainPlot;
    }

    // Format other episodes (only if present)
    if (otherEpisodes && otherEpisodes.length > 0) {
      result['Bisherige Episoden'] = this.formatEpisodes(otherEpisodes);
    }

    return result;
  }

  /**
   * Format episodes list with summaries
   */
  private formatEpisodes(episodes: OtherEpisodeContext[]): string {
    const statusLabels = this.locale === 'de' ? STATUS_LABELS_DE : STATUS_LABELS_EN;

    return episodes
      .sort((a, b) => a.episodeNumber - b.episodeNumber)
      .map((ep) => {
        const status = statusLabels[ep.status] || ep.status;
        const desc = ep.description ? ` — ${ep.description}` : '';
        let line = `- Episode ${ep.episodeNumber}: "${ep.title}"${desc} (Status: ${status})`;

        // Add summary if available (indented for readability)
        if (ep.bookSummary) {
          line += `\n  Zusammenfassung: ${ep.bookSummary}`;
        }

        return line;
      })
      .join('\n');
  }

  /**
   * Override formatForLLM to add consistency guidance
   */
  override formatForLLM(entity: BookCreatorSeriesContext, header?: string): string {
    const baseFormatted = super.formatForLLM(entity, header);

    // Add consistency guidance if there are other episodes
    if (entity.otherEpisodes && entity.otherEpisodes.length > 0) {
      const guidance = this.locale === 'de'
        ? `\n\n**Wichtig:** Achte auf Konsistenz mit den bisherigen Episoden. Vermeide Widersprüche und inhaltliche Dopplungen.`
        : `\n\n**Important:** Maintain consistency with previous episodes. Avoid contradictions and content duplications.`;

      return baseFormatted + guidance;
    }

    return baseFormatted;
  }
}

// Singleton Instance
export const otherEpisodesPreset = new OtherEpisodesPreset();
