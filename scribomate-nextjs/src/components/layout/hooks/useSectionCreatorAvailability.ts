'use client';

// src/components/layout/hooks/useSectionCreatorAvailability.ts
/**
 * Hook to check if Section Creator is accessible
 *
 * Section Creator requires:
 * - BookType to be selected
 * - At least 1 section to exist
 *
 * This hook safely checks these conditions even when
 * SectionContext is not available (returns false).
 */

import { useMemo } from 'react';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useSectionSafe } from '@/lib/contexts/SectionContext';

export interface UseSectionCreatorAvailabilityResult {
  /** Whether Section Creator can be accessed */
  canAccess: boolean;
  /** Whether book type is selected */
  hasBookType: boolean;
  /** Whether at least one section exists */
  hasSections: boolean;
}

/**
 * Check if Section Creator is accessible based on current book data
 */
export function useSectionCreatorAvailability(): UseSectionCreatorAvailabilityResult {
  const { data } = useScribomateBookStorage();
  const sectionContext = useSectionSafe();

  const hasBookType = useMemo(() => {
    return !!data?.book?.bookType;
  }, [data?.book?.bookType]);

  const hasSections = useMemo(() => {
    // If SectionContext is not available, we can't determine sections
    if (!sectionContext) return false;
    return sectionContext.sections.length > 0;
  }, [sectionContext]);

  const canAccess = useMemo(() => {
    return hasBookType && hasSections;
  }, [hasBookType, hasSections]);

  return {
    canAccess,
    hasBookType,
    hasSections,
  };
}

export default useSectionCreatorAvailability;
