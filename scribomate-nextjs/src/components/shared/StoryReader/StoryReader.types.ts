/**
 * StoryReader — neutral ViewModel
 *
 * Datasource-agnostic shape the StoryReader consumes. Both callers
 * (Story Spark `/read` page using cnt_books + cnt_book_sections, and the
 * Whiteboard sidepanel using in-memory `WhiteboardStoryConcept` +
 * `GeneratedWhiteboardSection`) normalize their inputs to this VM.
 *
 * The Reader knows nothing about Supabase rows or the Whiteboard types.
 */

export type StoryReaderMode = 'classic' | 'tonight' | 'cards' | 'whiteboard';

export interface StoryReaderSection {
  /** Stable identifier for keys + localStorage position persistence. */
  id: string;
  /** 0-indexed display order. */
  order: number;
  /** Section name / chapter title. */
  name: string;
  /** Plain text content (newline-paragraphs supported). */
  content: string;
  /** Pre-computed for the meta display — callers compute once during normalize. */
  wordCount: number;
}

export interface StoryReaderViewModel {
  bookId: string;
  title: string;
  /** Optional one-sentence pitch displayed under the title in serif italic. */
  pitch?: string;
  /** Drives the small mode-badge above the title; whiteboard origin shows no mode. */
  mode?: StoryReaderMode;
  sections: StoryReaderSection[];
}
