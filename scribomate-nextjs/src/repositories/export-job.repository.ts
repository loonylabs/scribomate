/**
 * ExportJobRepository
 *
 * Encapsulates queries against sys_jobs_export for shared access
 * across API routes (auth client) and agent pipelines (service-role client).
 *
 * Single Source of Truth: sys_jobs_export is THE canonical location for
 * export job data (audio, images, PDFs, etc.). No fallback to book_data.
 *
 * @since Speech-Aware Timeline Director v1.0
 */

import type { RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { SectionTranslations } from '@/shared/types/translation.types';
import { buildInternalProxyUrl } from '@/lib/storage/internalProxyUrl';

/** Audio data for a single section */
export interface SectionAudioData {
  audioUrl: string;
  durationSeconds: number;
  /** @deprecated jobId is no longer the primary source — audio lives in cnt_book_sections (AUD01) */
  jobId?: string;
}

/**
 * ExportJobRepository requires a client — no fallback to createClient().
 * The agent passes createExportServiceClient(), API routes pass their auth client.
 */
export class ExportJobRepository {
  constructor(private readonly client: RepositoryClient) {}

  /**
   * Load the canonical section audio state per section for a book.
   *
   * Reads from cnt_book_sections.translations[bookLanguage].ttsAudio (AUD01).
   * Returns a Record keyed by section_id with audioUrl and durationSeconds.
   */
  async loadCompletedSectionAudio(
    bookId: string
  ): Promise<Record<string, SectionAudioData>> {
    try {
      // 1. Get book language (stored in book_data.book.language JSONB)
      const { data: book, error: bookError } = (await this.client
        .from('cnt_books')
        .select('book_data')
        .eq('id', bookId)
        .single()) as { data: { book_data?: Record<string, any> } | null; error: any };

      if (bookError) throw bookError;

      const bookLanguage: string = book?.book_data?.book?.language ?? 'de';

      // 2. Load sections with translations
      const { data: sections, error } = (await this.client
        .from('cnt_book_sections')
        .select('id, translations')
        .eq('book_id', bookId)) as {
        data: { id: string; translations: unknown }[] | null;
        error: any;
      };

      if (error) throw error;
      if (!sections || sections.length === 0) return {};

      const result: Record<string, SectionAudioData> = {};

      for (const section of sections) {
        const translations = section.translations as SectionTranslations | null;
        const ttsAudio = translations?.[bookLanguage]?.ttsAudio;

        if (!ttsAudio?.storagePath) continue;

        result[section.id] = {
          audioUrl: buildInternalProxyUrl(ttsAudio.storagePath),
          durationSeconds: (ttsAudio.audioDurationMs ?? 0) / 1000,
        };
      }

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load completed section audio', {
        context: 'ExportJobRepository.loadCompletedSectionAudio',
        metadata: { bookId, error: errorMessage },
      });
      throw error;
    }
  }
}

/**
 * Factory function.
 * Like BookDataRepository, ExportJobRepository REQUIRES a client
 * (no fallback to SSR createClient) because its primary consumer
 * is the agent pipeline which runs without cookie context.
 */
export function createExportJobRepository(client: RepositoryClient): ExportJobRepository {
  return new ExportJobRepository(client);
}
