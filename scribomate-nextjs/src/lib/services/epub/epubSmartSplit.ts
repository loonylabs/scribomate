/**
 * EPUB Smart Auto-Paginate
 *
 * Capacity-aware pagination that replaces the naive "1 paragraph = 1 page" split.
 * Produces FlowEditorState with break positions and per-page configs.
 *
 * @since EPUB Flow Editor v2.0
 */

import type { IllustrationData } from '@/shared/types/tti.types';
import type {
  EpubPageBreak,
  EpubPageConfig,
  EpubPageTemplate,
  FlowEditorState,
  FlowEditorSectionState,
} from '@/shared/types/tti.layout.types';
import type { SectionIllustration, SectionMoment } from '@/shared/types/tti.moment.types';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';
import { splitIntoParagraphs } from '@/lib/utils/textSplit.utils';
import { computeContentHash } from './epubDerivation';

/** Approximate character capacities per template */
export const TEMPLATE_CAPACITIES: Record<EpubPageTemplate, number> = {
  'text-only': 1500,
  'image-top': 500,
  'image-bottom': 500,
  'image-left': 600,
  'fullscreen-overlay': 200,
};

/** Default image split percentages per template */
const DEFAULT_SPLIT: Record<EpubPageTemplate, number> = {
  'text-only': 0,
  'image-top': 60,
  'image-bottom': 60,
  'image-left': 45,
  'fullscreen-overlay': 100,
};

/**
 * Get text capacity adjusted for a custom image split percentage.
 *
 * Scales linearly: capacity = baseCapacity * (newTextPercent / defaultTextPercent).
 * Ignored for text-only (no image area) and fullscreen-overlay (no meaningful text area).
 */
export function getCapacityForSplit(
  template: EpubPageTemplate,
  imageSplitPercent?: number
): number {
  const baseCapacity = TEMPLATE_CAPACITIES[template];
  if (!imageSplitPercent) return baseCapacity;

  // No split adjustment for templates without a split axis
  if (template === 'text-only' || template === 'fullscreen-overlay') {
    return baseCapacity;
  }

  const defaultSplit = DEFAULT_SPLIT[template];
  const defaultTextPercent = 100 - defaultSplit;
  const newTextPercent = 100 - imageSplitPercent;

  return Math.round(baseCapacity * (newTextPercent / defaultTextPercent));
}

/**
 * Minimal section shape needed for smart splitting.
 */
interface SmartSplitSection {
  id: string;
  name: string;
  rewrite?: { content?: string } | null;
  selected_draft?: { content?: string } | null;
  selectedDraft?: { content?: string } | null;
}

export interface SmartSplitInput {
  sections: SmartSplitSection[];
  illustrationData: IllustrationData | null;
  selectedMoments: Record<string, string[]>;
}

interface ResolvedMoment {
  id: string;
  image: NonNullable<SectionMoment['image']>;
  aspectRatio?: SectionMoment['aspectRatio'];
}

/**
 * Smart auto-paginate: produces FlowEditorState from sections and illustration data.
 *
 * Algorithm per section:
 * 1. Get text, split into paragraphs
 * 2. Resolve available moments (images) for this section
 * 3. Greedily accumulate paragraphs until page capacity is exceeded
 * 4. Record break position (paragraph index) when page is "full"
 * 5. Assign moment images to pages that have them
 */
export function smartAutoSplit(input: SmartSplitInput): FlowEditorState {
  const { sections, illustrationData, selectedMoments } = input;
  const sectionStates: Record<string, FlowEditorSectionState> = {};

  for (const section of sections) {
    const content = getPrioritizedSectionContent(section);
    if (!content.trim()) continue;

    const paragraphs = splitIntoParagraphs(content);
    if (paragraphs.length === 0) continue;

    const moments = getMomentsForSection(
      section.id,
      illustrationData,
      selectedMoments
    );

    const sectionState = paginateSection(
      section.id,
      paragraphs,
      moments
    );

    sectionState.contentHash = computeContentHash(content);
    sectionStates[section.id] = sectionState;
  }

  return {
    sections: sectionStates,
    activeSectionId: sections.find((s) => sectionStates[s.id])?.id,
    version: 1,
  };
}

/**
 * Paginate a single section's paragraphs using greedy capacity accumulation.
 */
function paginateSection(
  sectionId: string,
  paragraphs: string[],
  moments: ResolvedMoment[]
): FlowEditorSectionState {
  const pageBreaks: EpubPageBreak[] = [];
  const pageConfigs: Record<number, EpubPageConfig> = {};
  let momentIndex = 0;
  let currentPageChars = 0;
  let pageStartIndex = 0;
  let segmentIndex = 0;
  let breakIdCounter = 0;

  for (let i = 0; i < paragraphs.length; i++) {
    const paraChars = paragraphs[i].trim().length;
    const hasMoment = momentIndex < moments.length;
    const template: EpubPageTemplate = hasMoment ? 'image-top' : 'text-only';
    const capacity = TEMPLATE_CAPACITIES[template];

    // If adding this paragraph would exceed capacity AND we already have content
    if (currentPageChars > 0 && currentPageChars + paraChars > capacity) {
      // Close current page: break AFTER previous paragraph
      pageBreaks.push({
        id: `auto-${sectionId}-${breakIdCounter++}`,
        paragraphIndex: i - 1,
      });

      // Configure the completed page
      const config = buildPageConfig(
        hasMoment && momentIndex < moments.length ? moments[momentIndex] : undefined,
        template
      );
      pageConfigs[segmentIndex] = config;
      if (config.momentId) momentIndex++;

      segmentIndex++;
      currentPageChars = paraChars;
      pageStartIndex = i;
    } else {
      currentPageChars += paraChars;
    }
  }

  // Configure the last page (after all breaks)
  const hasMoment = momentIndex < moments.length;
  const lastTemplate: EpubPageTemplate = hasMoment ? 'image-top' : 'text-only';
  pageConfigs[segmentIndex] = buildPageConfig(
    hasMoment ? moments[momentIndex] : undefined,
    lastTemplate
  );
  if (hasMoment) momentIndex++;

  // Assign remaining moments to existing pages that don't have images
  while (momentIndex < moments.length) {
    // Find a text-only page to assign this moment to
    const textOnlyIdx = Object.entries(pageConfigs).find(
      ([, cfg]) => cfg.template === 'text-only' && !cfg.momentId
    );
    if (textOnlyIdx) {
      const idx = Number(textOnlyIdx[0]);
      pageConfigs[idx] = buildPageConfig(moments[momentIndex], 'image-top');
      momentIndex++;
    } else {
      break; // No more text-only pages to assign to
    }
  }

  return {
    sectionId,
    pageBreaks,
    pageConfigs,
  };
}

/**
 * Build page config from an optional moment and template.
 */
function buildPageConfig(
  moment: ResolvedMoment | undefined,
  defaultTemplate: EpubPageTemplate
): EpubPageConfig {
  if (moment) {
    return {
      template: 'image-top',
      momentId: moment.id,
      imageUrl: moment.image.imageUrl,
      imageStoragePath: moment.image.storagePath,
      imageAspectRatio: moment.image.aspectRatio ?? moment.aspectRatio,
    };
  }
  return { template: defaultTemplate };
}

/**
 * Resolve selected moments for a section into usable moment data.
 * Only returns moments that have generated images.
 *
 * Extracted from epubAutoSplit.ts for reuse.
 */
export function getMomentsForSection(
  sectionId: string,
  illustrationData: IllustrationData | null,
  selectedMoments: Record<string, string[]>
): ResolvedMoment[] {
  if (!illustrationData) return [];

  const selectedIds = selectedMoments[sectionId];
  if (!selectedIds || selectedIds.length === 0) return [];

  const sectionData = illustrationData.sections[sectionId];
  if (!sectionData || !('moments' in sectionData)) return [];

  const sectionIllustration = sectionData as SectionIllustration;
  const allMoments = sectionIllustration.moments || [];

  const resolved: ResolvedMoment[] = [];
  for (const momentId of selectedIds) {
    const moment = allMoments.find((m) => m.id === momentId);
    if (moment?.image) {
      resolved.push({
        id: moment.id,
        image: moment.image,
        aspectRatio: moment.aspectRatio,
      });
    }
  }

  return resolved;
}
