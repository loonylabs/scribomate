/**
 * Normalize Whiteboard's in-memory story shape → StoryReaderViewModel
 *
 * The Whiteboard generates a concept + sections pair fully in-memory
 * before persisting. The Reader needs only the parts that drive the
 * editorial view — title, optional pitch (from `concept.plot.premise`),
 * and ordered sections.
 */

import type {
  WhiteboardStoryConcept,
  GeneratedWhiteboardSection,
} from '@/shared/types/whiteboard-story.types';
import type { StoryReaderViewModel, StoryReaderSection } from './StoryReader.types';

export interface NormalizeWhiteboardStoryArgs {
  bookId: string;
  concept: WhiteboardStoryConcept;
  sections: GeneratedWhiteboardSection[];
}

export function normalizeWhiteboardStory(
  args: NormalizeWhiteboardStoryArgs,
): StoryReaderViewModel {
  const sections: StoryReaderSection[] = args.sections
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((s, displayOrder) => ({
      id: `wb-section-${s.index}`,
      order: displayOrder,
      name: s.title,
      content: s.content,
      wordCount: s.wordCount ?? countWords(s.content),
    }));

  return {
    bookId: args.bookId,
    title: args.concept.title,
    pitch: args.concept.plot?.premise,
    mode: 'whiteboard',
    sections,
  };
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
