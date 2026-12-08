/**
 * EPUB Auto-Split Algorithm
 *
 * Splits book sections into EPUB pages.
 * Strategy: 1 paragraph + 1 moment image = 1 page.
 * Paragraphs without images get 'text-only' template.
 *
 * @since KDP EPUB Publishing Feature v1.0
 */

import type { IllustrationData } from '@/shared/types/tti.types';
import type { EpubPage, EpubPageTemplate, EpubBookLayout } from '@/shared/types/tti.layout.types';
import type { SectionIllustration, SectionMoment } from '@/shared/types/tti.moment.types';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';

/** Current algorithm version — increment when splitting logic changes */
export const AUTO_SPLIT_VERSION = 1;

/**
 * Minimal section shape needed for auto-splitting.
 * Compatible with both DB (snake_case) and TypeScript (camelCase) formats.
 */
interface AutoSplitSection {
  id: string;
  name: string;
  rewrite?: { content?: string } | null;
  selected_draft?: { content?: string } | null;
  selectedDraft?: { content?: string } | null;
}

export interface AutoSplitInput {
  sections: AutoSplitSection[];
  illustrationData: IllustrationData | null;
  selectedMoments: Record<string, string[]>;
}

interface ResolvedMoment {
  id: string;
  image: SectionMoment['image'];
  aspectRatio?: SectionMoment['aspectRatio'];
}

/**
 * Splits book sections into EPUB pages.
 *
 * Strategy:
 * - Each section is split into paragraphs (by double newline)
 * - Each paragraph becomes one page
 * - Moment images are assigned 1:1 to paragraphs (in order)
 * - Pages with images get 'image-top' template
 * - Pages without images get 'text-only' template
 * - First page of each section gets the section title
 */
export function autoSplitSectionsToPages(input: AutoSplitInput): EpubBookLayout {
  const { sections, illustrationData, selectedMoments } = input;
  const pages: EpubPage[] = [];
  let pageNumber = 1;

  for (const section of sections) {
    const content = getPrioritizedSectionContent(section);
    if (!content.trim()) continue;

    const paragraphs = content.split(/\n\n+/).filter((p) => p.trim());
    if (paragraphs.length === 0) continue;

    const sectionMoments = getMomentsForSection(
      section.id,
      illustrationData,
      selectedMoments
    );

    for (let i = 0; i < paragraphs.length; i++) {
      const moment = sectionMoments[i]; // 1:1 mapping, overflow → text-only
      const hasImage = !!moment?.image;

      const template: EpubPageTemplate = hasImage ? 'image-top' : 'text-only';

      pages.push({
        id: `${section.id}-p${i}`,
        pageNumber: pageNumber++,
        template,
        text: paragraphs[i].trim(),
        title: i === 0 ? section.name : undefined,
        imageUrl: moment?.image?.imageUrl,
        imageStoragePath: moment?.image?.storagePath,
        momentId: moment?.id,
        sectionId: section.id,
        imageAspectRatio: moment?.image?.aspectRatio ?? moment?.aspectRatio,
      });
    }
  }

  return {
    pages,
    updatedAt: new Date().toISOString(),
    autoSplitVersion: AUTO_SPLIT_VERSION,
  };
}

/**
 * Resolves selected moments for a section into usable moment data.
 * Only returns moments that have generated images.
 */
function getMomentsForSection(
  sectionId: string,
  illustrationData: IllustrationData | null,
  selectedMoments: Record<string, string[]>
): ResolvedMoment[] {
  if (!illustrationData) return [];

  // Get selected moment IDs for this section
  const selectedIds = selectedMoments[sectionId];
  if (!selectedIds || selectedIds.length === 0) return [];

  // Get section illustration data
  const sectionData = illustrationData.sections[sectionId];
  if (!sectionData || !('moments' in sectionData)) return [];

  const sectionIllustration = sectionData as SectionIllustration;
  const allMoments = sectionIllustration.moments || [];

  // Map selected IDs to actual moment objects, preserving selection order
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
