/**
 * BookSectionRepository for Next.js
 *
 * Handles persistence of book sections in the cnt_book_sections table.
 * Each section has its own row with all pipeline data (beats, drafts, etc.).
 * This replaces the old JSONB sections[] + finalizedSections{} pattern.
 *
 * @since Entity Schema Refactoring
 */

import { resolveClient, type RepositoryClient } from './createRepositoryClient';
import { logger } from '@/lib/logging';
import type { Json } from '@/lib/supabase/database.types';
import type {
  BookSection,
  BeatSuggestion,
  SectionDraft,
  CritiqueCategoryResult,
  SectionSummary,
  WizardStep,
} from '@/types/ScribomateBookData';

/**
 * Database row type for cnt_book_sections table
 */
interface BookSectionRow {
  id: string;
  book_id: string;
  section_order: number;
  name: string;
  description: string | null;
  beats: Json;
  selected_beat: Json;
  drafts: Json;
  selected_draft: Json;
  critique_categories: Json;
  rewrite: Json;
  summary: Json;
  suggestions: Json;
  pinned_items: Json;
  current_step: string | null;
  status: string | null;
  embedding?: number[] | null;
  embedding_updated_at?: string | null;
  word_count: number;
  created_at: string;
  updated_at: string;
}

/**
 * Maps database row to BookSection type
 */
function mapRowToBookSection(row: BookSectionRow): BookSection {
  return {
    id: row.id,
    bookId: row.book_id,
    sectionOrder: row.section_order,
    name: row.name,
    description: row.description ?? undefined,
    beats: (row.beats || []) as unknown as BeatSuggestion[],
    selectedBeat: (row.selected_beat ?? undefined) as unknown as BeatSuggestion | undefined,
    drafts: (row.drafts || []) as unknown as SectionDraft[],
    selectedDraft: (row.selected_draft ?? undefined) as unknown as SectionDraft | undefined,
    critiqueCategories: (row.critique_categories || []) as unknown as CritiqueCategoryResult[],
    rewrite: (row.rewrite ?? undefined) as unknown as SectionDraft | undefined,
    summary: (row.summary ?? undefined) as unknown as SectionSummary | undefined,
    suggestions: (row.suggestions || { beats: [], drafts: [], critiqueCategories: [] }) as BookSection['suggestions'],
    pinnedItems: (row.pinned_items || { beats: [], drafts: [], critiqueCategories: [] }) as BookSection['pinnedItems'],
    currentStep: (row.current_step || 'beats') as WizardStep,
    status: (row.status || 'draft') as BookSection['status'],
    wordCount: row.word_count,
  };
}

/**
 * Input for creating a book section
 */
export interface CreateBookSectionInput {
  bookId: string;
  sectionOrder: number;
  name: string;
  description?: string;
}

/**
 * Extended input for creating sections with pre-populated content.
 * Used by the agent's whiteboard-story mode where sections are generated
 * with full draft content in a single step.
 */
export interface CreateBookSectionWithContentInput extends CreateBookSectionInput {
  selectedDraft?: {
    id: string;
    title: string;
    content: string;
    approach: string;
    generatedAt: string;
  };
  currentStep?: WizardStep;
  status?: 'draft' | 'in_progress' | 'finalized';
  wordCount?: number;
}

export class BookSectionRepository {
  constructor(private readonly client?: RepositoryClient) {}

  /**
   * Create a new section
   */
  async create(input: CreateBookSectionInput): Promise<BookSection> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating book section', {
        context: 'BookSectionRepository.create',
        metadata: { bookId: input.bookId, sectionOrder: input.sectionOrder, name: input.name }
      });

      const { data, error } = await supabase.from('cnt_book_sections')
        .insert({
          book_id: input.bookId,
          section_order: input.sectionOrder,
          name: input.name,
          description: input.description ?? null,
          beats: [],
          selected_beat: null,
          drafts: [],
          selected_draft: null,
          critique_categories: [],
          rewrite: null,
          summary: null,
          suggestions: { beats: [], drafts: [], critiqueCategories: [] },
          pinned_items: { beats: [], drafts: [], critiqueCategories: [] },
          current_step: 'beats',
          status: 'draft',
          word_count: 0,
        })
        .select()
        .single();

      if (error) throw error;

      logger.info('Book section created', {
        context: 'BookSectionRepository.create',
        metadata: { sectionId: data.id, bookId: input.bookId }
      });

      return mapRowToBookSection(data as unknown as BookSectionRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create book section', {
        context: 'BookSectionRepository.create',
        metadata: { bookId: input.bookId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load section by ID
   */
  // EGRESS OPTIMIZATION: Define explicit columns for section queries
  private static readonly SECTION_COLUMNS = `
    id, book_id, section_order, name, description,
    beats, selected_beat, drafts, selected_draft,
    critique_categories, rewrite, summary,
    suggestions, pinned_items, current_step, status, word_count,
    created_at, updated_at
  `;

  /**
   * Load section by ID
   */
  async loadById(id: string): Promise<BookSection | undefined> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns exclude embedding fields
      const { data, error } = await supabase.from('cnt_book_sections')
        .select(BookSectionRepository.SECTION_COLUMNS)
        .eq('id', id)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return undefined;
        }
        throw error;
      }

      return mapRowToBookSection(data as unknown as BookSectionRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load section by ID', {
        context: 'BookSectionRepository.loadById',
        metadata: { id, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Load all sections for a book
   */
  async loadByBookId(bookId: string): Promise<BookSection[]> {
    const supabase = await resolveClient(this.client);

    try {
      // EGRESS OPTIMIZATION: Explicit columns exclude embedding fields
      const { data, error } = await supabase.from('cnt_book_sections')
        .select(BookSectionRepository.SECTION_COLUMNS)
        .eq('book_id', bookId)
        .order('section_order', { ascending: true });

      if (error) throw error;

      return (data || []).map((row) => mapRowToBookSection(row as BookSectionRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to load sections by book ID', {
        context: 'BookSectionRepository.loadByBookId',
        metadata: { bookId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Update a section
   */
  async update(id: string, updates: Partial<BookSection>): Promise<BookSection> {
    const supabase = await resolveClient(this.client);

    try {
      const updateData: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      // Track if exportable content changes (for PDF/Audio outdated detection)
      let contentChanged = false;

      if (updates.name !== undefined) updateData.name = updates.name;
      if (updates.description !== undefined) updateData.description = updates.description;
      if (updates.sectionOrder !== undefined) updateData.section_order = updates.sectionOrder;
      if (updates.beats !== undefined) updateData.beats = updates.beats;
      if (updates.selectedBeat !== undefined) updateData.selected_beat = updates.selectedBeat;
      if (updates.drafts !== undefined) updateData.drafts = updates.drafts;
      if (updates.selectedDraft !== undefined) {
        updateData.selected_draft = updates.selectedDraft;
        contentChanged = true;
      }
      if (updates.critiqueCategories !== undefined) updateData.critique_categories = updates.critiqueCategories;
      if (updates.rewrite !== undefined) {
        updateData.rewrite = updates.rewrite;
        contentChanged = true;
      }
      if (updates.summary !== undefined) updateData.summary = updates.summary;
      if (updates.suggestions !== undefined) updateData.suggestions = updates.suggestions;
      if (updates.pinnedItems !== undefined) updateData.pinned_items = updates.pinnedItems;
      if (updates.currentStep !== undefined) updateData.current_step = updates.currentStep;
      if (updates.status !== undefined) updateData.status = updates.status;
      if (updates.wordCount !== undefined) updateData.word_count = updates.wordCount;

      // Update content_updated_at only when exportable content changes
      if (contentChanged) {
        updateData.content_updated_at = new Date().toISOString();
      }

      const { data, error } = await supabase.from('cnt_book_sections')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      logger.debug('Book section updated', {
        context: 'BookSectionRepository.update',
        metadata: { sectionId: id }
      });

      return mapRowToBookSection(data as unknown as BookSectionRow);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update book section', {
        context: 'BookSectionRepository.update',
        metadata: { id, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Update a specific pipeline step
   */
  async updatePipelineStep(
    sectionId: string,
    step: WizardStep,
    stepData: unknown
  ): Promise<void> {
    const supabase = await resolveClient(this.client);

    try {
      const stepFieldMap: Record<WizardStep, string> = {
        beats: 'selected_beat',
        drafts: 'selected_draft',
        critique: 'critique_categories',
        rewrite: 'rewrite',
        summary: 'summary',
      };

      // Steps that modify exportable content (for PDF/Audio outdated detection)
      const contentSteps: WizardStep[] = ['drafts', 'rewrite'];

      const updateData: Record<string, unknown> = {
        [stepFieldMap[step]]: stepData,
        current_step: step,
        updated_at: new Date().toISOString(),
      };

      // Update content_updated_at only for content-changing steps
      if (contentSteps.includes(step)) {
        updateData.content_updated_at = new Date().toISOString();
      }

      const { error } = await supabase.from('cnt_book_sections')
        .update(updateData)
        .eq('id', sectionId);

      if (error) throw error;

      logger.debug('Pipeline step updated', {
        context: 'BookSectionRepository.updatePipelineStep',
        metadata: { sectionId, step }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to update pipeline step', {
        context: 'BookSectionRepository.updatePipelineStep',
        metadata: { sectionId, step, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Add suggestions to a section
   */
  async addSuggestions(
    sectionId: string,
    suggestionType: 'beats' | 'drafts' | 'critiqueCategories',
    suggestions: BeatSuggestion[] | SectionDraft[] | CritiqueCategoryResult[]
  ): Promise<void> {
    const supabase = await resolveClient(this.client);

    try {
      // First load current suggestions
      const current = await this.loadById(sectionId);
      if (!current) {
        throw new Error(`Section ${sectionId} not found`);
      }

      const updatedSuggestions = {
        ...current.suggestions,
        [suggestionType]: suggestions,
      };

      const { error } = await supabase.from('cnt_book_sections')
        .update({
          suggestions: updatedSuggestions as unknown as Json,
          updated_at: new Date().toISOString(),
        })
        .eq('id', sectionId);

      if (error) throw error;

      logger.debug('Suggestions added to section', {
        context: 'BookSectionRepository.addSuggestions',
        metadata: { sectionId, suggestionType, count: suggestions.length }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to add suggestions', {
        context: 'BookSectionRepository.addSuggestions',
        metadata: { sectionId, suggestionType, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete a section
   */
  async delete(id: string): Promise<{ success: boolean }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting book section', {
        context: 'BookSectionRepository.delete',
        metadata: { id }
      });

      const { error } = await supabase.from('cnt_book_sections')
        .delete()
        .eq('id', id);

      if (error) throw error;

      logger.info('Book section deleted', {
        context: 'BookSectionRepository.delete',
        metadata: { sectionId: id }
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete book section', {
        context: 'BookSectionRepository.delete',
        metadata: { id, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Delete all sections for a book
   */
  async deleteByBookId(bookId: string): Promise<{ success: boolean; count: number }> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Deleting all sections for book', {
        context: 'BookSectionRepository.deleteByBookId',
        metadata: { bookId }
      });

      const { error, count } = await supabase.from('cnt_book_sections')
        .delete()
        .eq('book_id', bookId);

      if (error) throw error;

      logger.info('All sections deleted for book', {
        context: 'BookSectionRepository.deleteByBookId',
        metadata: { bookId, count }
      });

      return { success: true, count: count || 0 };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to delete sections for book', {
        context: 'BookSectionRepository.deleteByBookId',
        metadata: { bookId, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Bulk create sections
   */
  async createMany(sections: CreateBookSectionInput[]): Promise<BookSection[]> {
    if (sections.length === 0) return [];

    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating multiple sections', {
        context: 'BookSectionRepository.createMany',
        metadata: { count: sections.length }
      });

      const rows = sections.map((s) => ({
        book_id: s.bookId,
        section_order: s.sectionOrder,
        name: s.name,
        description: s.description ?? null,
        beats: [],
        selected_beat: null,
        drafts: [],
        selected_draft: null,
        critique_categories: [],
        rewrite: null,
        summary: null,
        suggestions: { beats: [], drafts: [], critiqueCategories: [] },
        pinned_items: { beats: [], drafts: [], critiqueCategories: [] },
        current_step: 'beats',
        status: 'draft',
        word_count: 0,
      }));

      const { data, error } = await supabase.from('cnt_book_sections')
        .insert(rows)
        .select();

      if (error) throw error;

      logger.info('Multiple sections created', {
        context: 'BookSectionRepository.createMany',
        metadata: { count: data.length }
      });

      return (data || []).map((row) => mapRowToBookSection(row as BookSectionRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create multiple sections', {
        context: 'BookSectionRepository.createMany',
        metadata: { count: sections.length, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Bulk create sections with pre-populated content.
   * Used by the agent's whiteboard-story mode where sections arrive fully written.
   */
  async createManyWithContent(sections: CreateBookSectionWithContentInput[]): Promise<BookSection[]> {
    if (sections.length === 0) return [];

    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Creating multiple sections with content', {
        context: 'BookSectionRepository.createManyWithContent',
        metadata: { count: sections.length }
      });

      const rows = sections.map((s) => ({
        book_id: s.bookId,
        section_order: s.sectionOrder,
        name: s.name,
        description: s.description ?? null,
        beats: null,
        selected_beat: null,
        drafts: null,
        selected_draft: s.selectedDraft ?? null,
        critique_categories: null,
        rewrite: null,
        summary: null,
        suggestions: null,
        pinned_items: null,
        current_step: s.currentStep ?? 'summary',
        status: s.status ?? 'finalized',
        word_count: s.wordCount ?? 0,
      }));

      const { data, error } = await supabase.from('cnt_book_sections')
        .insert(rows)
        .select();

      if (error) throw error;

      logger.info('Multiple sections with content created', {
        context: 'BookSectionRepository.createManyWithContent',
        metadata: { count: data.length }
      });

      return (data || []).map((row) => mapRowToBookSection(row as BookSectionRow));
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to create multiple sections with content', {
        context: 'BookSectionRepository.createManyWithContent',
        metadata: { count: sections.length, error: errorMessage }
      });
      throw error;
    }
  }

  /**
   * Write word-level karaoke timestamps for a section+locale using Read-Merge-Write.
   * Preserves all other locale entries and existing fields (e.g. ttsAudio).
   * Idempotent: re-running overwrites existing karaokeTimestamps for that locale.
   *
   * @since KAR01
   */
  async writeKaraokeTimestamps(
    sectionId: string,
    locale: string,
    timestamps: Array<{ word: string; start: number; end: number }>,
    generatedAt: string
  ): Promise<void> {
    const supabase = await resolveClient(this.client);

    try {
      // 1. Read existing translations
      const { data, error } = await supabase
        .from('cnt_book_sections')
        .select('translations')
        .eq('id', sectionId)
        .single();

      if (error || !data) {
        throw new Error(`Section not found: ${sectionId}`);
      }

      // 2. Merge: update locale entry, preserve rest
      const existing = (data.translations ?? {}) as Record<string, unknown>;
      const localeEntry = (existing[locale] ?? {}) as Record<string, unknown>;

      const updated = {
        ...existing,
        [locale]: {
          ...localeEntry,
          karaokeTimestamps: timestamps,
          karaokeGeneratedAt: generatedAt,
        },
      };

      // 3. Write back
      const { error: updateError } = await supabase
        .from('cnt_book_sections')
        .update({ translations: updated as unknown as Json })
        .eq('id', sectionId);

      if (updateError) {
        throw new Error(`Failed to write karaoke timestamps: ${updateError.message}`);
      }

      logger.debug('Karaoke timestamps written', {
        context: 'BookSectionRepository.writeKaraokeTimestamps',
        metadata: { sectionId, locale, wordCount: timestamps.length },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to write karaoke timestamps', {
        context: 'BookSectionRepository.writeKaraokeTimestamps',
        metadata: { sectionId, locale, error: errorMessage },
      });
      throw error;
    }
  }

  /**
   * Load word-level karaoke timestamps for all sections of a book in one query.
   * Returns a map of sectionId → timestamps for the given locale.
   * Sections without timestamps for that locale are omitted.
   *
   * @since KAR02
   */
  async loadKaraokeTimestampsByBookId(
    bookId: string,
    locale: string,
  ): Promise<Record<string, Array<{ word: string; start: number; end: number }>>> {
    const supabase = await resolveClient(this.client);

    const { data, error } = await supabase
      .from('cnt_book_sections')
      .select('id, translations')
      .eq('book_id', bookId);

    if (error) {
      throw new Error(`Failed to load karaoke timestamps: ${error.message}`);
    }

    const result: Record<string, Array<{ word: string; start: number; end: number }>> = {};
    for (const row of data ?? []) {
      const translations = (row.translations ?? {}) as Record<string, unknown>;
      const localeEntry = translations[locale] as Record<string, unknown> | undefined;
      const timestamps = localeEntry?.karaokeTimestamps as Array<{ word: string; start: number; end: number }> | undefined;
      if (timestamps && timestamps.length > 0) {
        result[row.id] = timestamps;
      }
    }

    return result;
  }

  /**
   * Reorder sections
   */
  async reorder(bookId: string, sectionIds: string[]): Promise<void> {
    const supabase = await resolveClient(this.client);

    try {
      logger.debug('Reordering sections', {
        context: 'BookSectionRepository.reorder',
        metadata: { bookId, count: sectionIds.length }
      });

      // Update each section with new order
      for (let i = 0; i < sectionIds.length; i++) {
        const { error } = await supabase.from('cnt_book_sections')
          .update({
            section_order: i + 1,
            updated_at: new Date().toISOString(),
          })
          .eq('id', sectionIds[i])
          .eq('book_id', bookId);

        if (error) throw error;
      }

      logger.info('Sections reordered', {
        context: 'BookSectionRepository.reorder',
        metadata: { bookId, count: sectionIds.length }
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('Failed to reorder sections', {
        context: 'BookSectionRepository.reorder',
        metadata: { bookId, error: errorMessage }
      });
      throw error;
    }
  }
}

// Factory function
export function createBookSectionRepository(client?: RepositoryClient): BookSectionRepository {
  return new BookSectionRepository(client);
}
