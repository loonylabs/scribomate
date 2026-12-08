/**
 * EPUB Page Derivation
 *
 * Pure function that derives EpubPage[] from FlowEditorState + section content.
 * This is the single source of truth for converting page break positions
 * into the EpubPage[] array consumed by the export service.
 *
 * @since EPUB Flow Editor v2.0
 */

import type {
  EpubPage,
  EpubPageConfig,
  EpubPageTemplate,
  FlowEditorState,
  FlowEditorSectionState,
  EpubPageBreak,
} from '@/shared/types/tti.layout.types';
import { splitIntoParagraphs, splitIntoSentences } from '@/lib/utils/textSplit.utils';

/**
 * Minimal section shape needed for derivation.
 */
interface DerivationSection {
  id: string;
  name: string;
  rewrite?: { content?: string } | null;
  selected_draft?: { content?: string } | null;
  selectedDraft?: { content?: string } | null;
}

/**
 * A text segment created by splitting section text at page break positions.
 */
interface TextSegment {
  text: string;
  isFirstInSection: boolean;
  sectionId: string;
  sectionName: string;
}

/**
 * Derive EpubPage[] from flow editor state and section content.
 *
 * Algorithm:
 * 1. For each section in order, get its text and split into paragraphs
 * 2. Use break positions to segment paragraphs into page-sized chunks
 * 3. Apply per-segment config (template, image) or defaults
 * 4. Produce sequential page numbers across all sections
 */
export function deriveEpubPages(
  flowState: FlowEditorState,
  sections: DerivationSection[],
  getPrioritizedContent: (section: DerivationSection) => string
): EpubPage[] {
  const pages: EpubPage[] = [];
  let pageNumber = 1;

  for (const section of sections) {
    const sectionState = flowState.sections[section.id];
    if (!sectionState) continue;

    const content = getPrioritizedContent(section);
    if (!content.trim()) continue;

    const segments = splitSectionIntoSegments(
      content,
      sectionState,
      section.id,
      section.name
    );

    for (let segIdx = 0; segIdx < segments.length; segIdx++) {
      const segment = segments[segIdx];
      const config = sectionState.pageConfigs[segIdx];
      const template: EpubPageTemplate = config?.template ?? 'text-only';

      pages.push({
        id: `${section.id}-flow-p${segIdx}`,
        pageNumber: pageNumber++,
        template,
        text: segment.text,
        title: segment.isFirstInSection ? segment.sectionName : undefined,
        imageUrl: config?.imageUrl,
        imageStoragePath: config?.imageStoragePath,
        momentId: config?.momentId,
        sectionId: segment.sectionId,
        imageAspectRatio: config?.imageAspectRatio,
        imageSplitPercent: config?.imageSplitPercent,
        focalPoint: config?.focalPoint,
        imageZoom: config?.imageZoom,
      });
    }
  }

  return pages;
}

/**
 * Split section content into text segments based on page break positions.
 *
 * Breaks can be at paragraph boundaries or within paragraphs (sentence-level).
 * The result is an array of text segments, one per "page".
 */
export function splitSectionIntoSegments(
  content: string,
  sectionState: FlowEditorSectionState,
  sectionId: string,
  sectionName: string
): TextSegment[] {
  const paragraphs = splitIntoParagraphs(content);
  if (paragraphs.length === 0) return [];

  // Pre-split paragraphs into sentences for sentence-level breaks
  const paragraphSentences = paragraphs.map((p) => splitIntoSentences(p));

  // Sort breaks by position (paragraphIndex, then sentenceIndex)
  const sortedBreaks = [...sectionState.pageBreaks].sort((a, b) => {
    if (a.paragraphIndex !== b.paragraphIndex) {
      return a.paragraphIndex - b.paragraphIndex;
    }
    return (a.sentenceIndex ?? Infinity) - (b.sentenceIndex ?? Infinity);
  });

  // Validate and clamp breaks to actual content bounds
  const validBreaks = sortedBreaks.filter(
    (b) => b.paragraphIndex >= 0 && b.paragraphIndex < paragraphs.length
  );

  if (validBreaks.length === 0) {
    // No breaks → entire section is one segment
    return [
      {
        text: paragraphs.map((p) => p.trim()).join('\n\n'),
        isFirstInSection: true,
        sectionId,
        sectionName,
      },
    ];
  }

  const segments: TextSegment[] = [];
  let currentParagraphStart = 0;
  let currentSentenceStart = 0;

  for (const breakPoint of validBreaks) {
    const segmentText = collectText(
      paragraphSentences,
      currentParagraphStart,
      currentSentenceStart,
      breakPoint.paragraphIndex,
      breakPoint.sentenceIndex
    );

    if (segmentText.trim()) {
      segments.push({
        text: segmentText,
        isFirstInSection: segments.length === 0,
        sectionId,
        sectionName,
      });
    }

    // Advance past the break
    if (breakPoint.sentenceIndex !== undefined) {
      const maxSentence = paragraphSentences[breakPoint.paragraphIndex]?.length ?? 0;
      if (breakPoint.sentenceIndex + 1 >= maxSentence) {
        // Break at last sentence of paragraph → next segment starts at next paragraph
        currentParagraphStart = breakPoint.paragraphIndex + 1;
        currentSentenceStart = 0;
      } else {
        currentParagraphStart = breakPoint.paragraphIndex;
        currentSentenceStart = breakPoint.sentenceIndex + 1;
      }
    } else {
      // Break after entire paragraph
      currentParagraphStart = breakPoint.paragraphIndex + 1;
      currentSentenceStart = 0;
    }
  }

  // Remaining text after last break
  if (currentParagraphStart < paragraphs.length) {
    const remainingText = collectText(
      paragraphSentences,
      currentParagraphStart,
      currentSentenceStart,
      paragraphs.length - 1,
      undefined
    );

    if (remainingText.trim()) {
      segments.push({
        text: remainingText,
        isFirstInSection: segments.length === 0,
        sectionId,
        sectionName,
      });
    }
  }

  return segments;
}

/**
 * Collect text from paragraph/sentence ranges into a single string.
 * Includes text from startPara:startSentence through endPara:endSentence (inclusive).
 */
function collectText(
  paragraphSentences: string[][],
  startPara: number,
  startSentence: number,
  endPara: number,
  endSentence: number | undefined
): string {
  const parts: string[] = [];

  for (let pIdx = startPara; pIdx <= endPara && pIdx < paragraphSentences.length; pIdx++) {
    const sentences = paragraphSentences[pIdx];
    if (!sentences || sentences.length === 0) continue;

    const sStart = pIdx === startPara ? startSentence : 0;
    const sEnd =
      pIdx === endPara && endSentence !== undefined
        ? Math.min(endSentence, sentences.length - 1)
        : sentences.length - 1;

    const paraText = sentences.slice(sStart, sEnd + 1).join(' ');
    if (paraText.trim()) {
      parts.push(paraText.trim());
    }
  }

  return parts.join('\n\n');
}

/**
 * Simple content hash for drift detection.
 * Uses a fast DJB2-like hash — not cryptographic, just for comparison.
 */
export function computeContentHash(content: string): string {
  let hash = 5381;
  for (let i = 0; i < content.length; i++) {
    hash = ((hash << 5) + hash + content.charCodeAt(i)) | 0;
  }
  return `djb2:${(hash >>> 0).toString(36)}`;
}
