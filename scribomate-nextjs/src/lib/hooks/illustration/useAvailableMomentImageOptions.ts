/**
 * useAvailableMomentImageOptions Hook
 *
 * Builds the cross-section list of all moments-with-images for a book and
 * shapes them as `MomentImageOption[]` ready to feed into the generic
 * `ImagePickerModal` (`kind: 'moments'`). Each option carries the active
 * image as its base plus all variants from `useImageHistoryBatch`.
 *
 * Consumers that need both the picker-shaped list and the raw moment list
 * (e.g. for filtering "other moments with images") can read both off the
 * return value to avoid recomputing.
 *
 * @since Library Picker on Snap-Zone Feature
 */

'use client';

import { useMemo } from 'react';
import { useImageHistoryBatch } from './useImageHistoryBatch';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import type { IllustrationData } from '@/shared/types/tti.types';
import type { SectionMoment } from '@/shared/types/tti.moment.types';
import type { MomentImageOption } from '@/components/shared/ImagePicker';

// =============================================================================
// Types
// =============================================================================

export interface UseAvailableMomentImageOptionsParams {
  bookId: string;
  illustrationData: IllustrationData | null | undefined;
  chapters: Array<{ id: string; name: string }>;
  /** When false, batch-history is not fetched. Default: true. */
  enabled?: boolean;
}

export type MomentWithSection = SectionMoment & {
  sectionId: string;
  sectionName: string;
};

export interface UseAvailableMomentImageOptionsReturn {
  /** Picker-shaped list (base + variants) for `ImagePickerModal` `kind: 'moments'` */
  momentImageOptions: MomentImageOption[];
  /** Raw moment list with section metadata — useful for cross-section consumers */
  allMomentsWithImages: MomentWithSection[];
  /** Whether at least one section moment has an image (drives UI affordances) */
  hasAnyBookImages: boolean;
}

// =============================================================================
// Hook
// =============================================================================

export function useAvailableMomentImageOptions({
  bookId,
  illustrationData,
  chapters,
  enabled = true,
}: UseAvailableMomentImageOptionsParams): UseAvailableMomentImageOptionsReturn {
  const hasAnyBookImages = useMemo(() => {
    const sections = illustrationData?.sections;
    if (!sections) return false;
    return Object.values(sections).some((sectionData) => {
      if (isSectionIllustration(sectionData)) {
        return sectionData.moments?.some((m) => !!m.image?.imageUrl);
      }
      return false;
    });
  }, [illustrationData]);

  const variantBatchHistory = useImageHistoryBatch({
    bookId,
    enabled: enabled && hasAnyBookImages,
  });

  const allMomentsWithImages = useMemo<MomentWithSection[]>(() => {
    const sections = illustrationData?.sections;
    if (!sections) return [];
    const result: MomentWithSection[] = [];
    for (const chapter of chapters) {
      const sectionData = sections[chapter.id];
      if (sectionData && isSectionIllustration(sectionData)) {
        for (const moment of sectionData.moments || []) {
          if (moment.image?.imageUrl) {
            result.push({ ...moment, sectionId: chapter.id, sectionName: chapter.name });
          }
        }
      }
    }
    return result;
  }, [chapters, illustrationData]);

  const momentImageOptions = useMemo<MomentImageOption[]>(() => {
    return allMomentsWithImages.map((m) => {
      const historyImages = variantBatchHistory.moments[m.id] || [];
      const activeStoragePath = m.image?.storagePath;
      const variantImages = historyImages
        .filter((img) => img.storagePath !== activeStoragePath)
        .map((img) => ({
          id: img.id,
          imageUrl: img.signedUrl,
          storagePath: img.storagePath,
          variantPrompt: img.variantPrompt,
        }));
      return {
        id: m.id,
        title: m.title,
        description: m.description || m.title,
        storagePath: activeStoragePath || '',
        imageUrl: m.image?.imageUrl || '',
        sectionId: m.sectionId,
        sectionName: m.sectionName,
        variants: variantImages.length > 0 ? variantImages : undefined,
      };
    });
  }, [allMomentsWithImages, variantBatchHistory.moments]);

  return { momentImageOptions, allMomentsWithImages, hasAnyBookImages };
}
