/**
 * useSectionMoments Hook
 *
 * Manages extraction and persistence of visual "moments" from story sections.
 * Each moment represents a scene suitable for image generation.
 *
 * @since Multi-Image Feature v1.0
 */

'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/lib/hooks/useToast';
import type { QuotaInfo } from '@/lib/contexts/ToastContext';
import { apiClient } from '@/lib/services/api.client';
import { API_ENDPOINTS } from '@/config/api.endpoints';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { logger } from '@/lib/logging';
import { findAnchorPosition } from '@/lib/utils';
import type {
  SectionMoment,
  SectionIllustration,
  MomentDensity,
} from '@/shared/types/tti.moment.types';
import { getSceneLocation } from '@/shared/types/tti.moment.helpers';
import type { IllustrationData, IllustrationSavePayload } from '@/shared/types/tti.types';
import type { PreviousSectionContext, SceneLocation } from '@/shared/types/tti.scene.types';
import type { ReassignMomentLocationResult } from '@/shared/types/tti.usecase.types';

import { apiFetch } from '@/lib/api/apiFetch';
interface SectionData {
  id: string;
  name: string;
  selectedDraft?: {
    content?: string;
  };
}

interface UseSectionMomentsParams {
  bookId: string;
  sections: SectionData[];
  /** Characters for moment-character linking (multi-character support) */
  characters: Array<{ id: string; name: string }>;
  storyTitle: string;
  /** Current illustration data from book_data */
  illustrationData?: IllustrationData | null;
  /** Callback to save illustration data updates (supports targeted momentUpdate) */
  saveIllustrationData: (updates: IllustrationSavePayload) => Promise<void>;
}

export interface UseSectionMomentsReturn {
  /** Get moments for a specific section */
  getMoments: (sectionId: string) => SectionMoment[];
  /** Extract moments for a section via AI */
  extractMoments: (sectionId: string, momentDensity?: MomentDensity) => Promise<SectionMoment[] | null>;
  /** Update a single moment's image data */
  updateMomentImage: (
    sectionId: string,
    momentId: string,
    imageData: NonNullable<SectionMoment['image']>
  ) => Promise<void>;
  /** Update a single moment's optimized prompt (after preprocessing) */
  updateMomentOptimizedPrompt: (
    sectionId: string,
    momentId: string,
    optimizedPrompt: string
  ) => Promise<void>;
  /** Update arbitrary editable moment fields (description, mood, visualElements, cameraPerspective, sceneLocationId) */
  updateMomentFields: (
    sectionId: string,
    momentId: string,
    fields: Partial<Pick<SectionMoment, 'description' | 'mood' | 'visualElements' | 'cameraPerspective' | 'sceneLocationId'>>
  ) => Promise<void>;
  /** Add a manually created moment to a section */
  addManualMoment: (
    sectionId: string,
    title: string,
    description: string
  ) => Promise<SectionMoment | null>;
  /** Add a moment to a section from an existing library image (storagePath/imageUrl) */
  addMomentFromImage: (
    sectionId: string,
    imageData: {
      storagePath: string;
      imageUrl: string;
      prompt: string;
      generatedAt: string;
      aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
    }
  ) => Promise<SectionMoment | null>;
  /** Discover a new moment via AI (fills narrative gaps) and insert at correct position */
  discoverMoment: (sectionId: string) => Promise<SectionMoment | null>;
  /** Check if discovery is in progress for a section */
  isDiscovering: (sectionId: string) => boolean;
  /** Delete a moment from a section (also cleans up momentLayout references) */
  deleteMoment: (sectionId: string, momentId: string) => Promise<void>;
  /** Update a moment's title and description */
  updateMomentText: (
    sectionId: string,
    momentId: string,
    title: string,
    description: string
  ) => Promise<void>;
  /** Update a location in the central locations store (e.g. add pinned elements) */
  updateLocation: (locationId: string, location: SceneLocation) => Promise<void>;
  /** Reassign a moment to a different location via LLM analysis */
  reassignMomentLocation: (
    sectionId: string,
    momentId: string,
    sectionContent: string,
    storyTitle: string,
  ) => Promise<ReassignMomentLocationResult | null>;
  /** Apply a reassignment recommendation (after user confirms) */
  applyReassignment: (
    sectionId: string,
    momentId: string,
    reassignment: ReassignMomentLocationResult,
  ) => Promise<void>;
  /** Check if reassignment is in progress for a moment */
  isReassigning: (momentId: string) => boolean;
  /** Check if extraction is in progress for a section */
  isExtracting: (sectionId: string) => boolean;
  /** Error for a section extraction */
  getError: (sectionId: string) => string | undefined;
  /** Clear error for a section */
  clearError: (sectionId: string) => void;
  /** Get all sections with moments */
  sectionsWithMoments: string[];
}

/**
 * useSectionMoments Hook
 */
export function useSectionMoments({
  bookId,
  sections,
  characters,
  storyTitle,
  illustrationData,
  saveIllustrationData,
}: UseSectionMomentsParams): UseSectionMomentsReturn {
  const { t } = useTranslation();
  const toast = useToast();

  // Track extracting/discovering/reassigning state per section/moment
  const [extractingMap, setExtractingMap] = useState<Record<string, boolean>>({});
  const [discoveringMap, setDiscoveringMap] = useState<Record<string, boolean>>({});
  const [reassigningMap, setReassigningMap] = useState<Record<string, boolean>>({});
  const [errorsMap, setErrorsMap] = useState<Record<string, string>>({});

  // Track mounted state
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  /**
   * Get moments for a specific section from illustration data
   */
  const getMoments = useCallback(
    (sectionId: string): SectionMoment[] => {
      if (!illustrationData?.sections) return [];

      const sectionData = illustrationData.sections[sectionId];
      if (!sectionData) return [];

      // Check if it's the new SectionIllustration format
      if ('moments' in sectionData && Array.isArray(sectionData.moments)) {
        return sectionData.moments;
      }

      // Legacy SectionImage format - no moments
      return [];
    },
    [illustrationData]
  );

  /**
   * Build previousSections context from already-extracted sections.
   * For extractMoments: includes sections 0..currentSectionIndex-1
   * For discoverMoment: includes all OTHER sections
   */
  const buildPreviousSections = useCallback(
    (currentSectionIndex: number, excludeCurrent = true): PreviousSectionContext[] | undefined => {
      if (!illustrationData?.sections) return undefined;

      const result: PreviousSectionContext[] = [];

      for (let i = 0; i < sections.length; i++) {
        if (excludeCurrent && i >= currentSectionIndex) break;
        if (i === currentSectionIndex) continue;

        const sId = sections[i].id;
        const sData = illustrationData.sections[sId];
        if (!sData || !('moments' in sData) || !Array.isArray(sData.moments)) continue;
        if (sData.moments.length === 0) continue;

        result.push({
          sectionIndex: i,
          sectionId: sId,
          title: sections[i].name,
          moments: sData.moments.map((m) => ({
            id: m.id,
            title: m.title,
            description: m.description,
            sceneElements: m.sceneElements,
            characterIds: m.characterIds,
            mood: m.mood,
            visualElements: m.visualElements,
            sceneLocation: getSceneLocation(m, illustrationData?.locations),
          })),
        });
      }

      return result.length > 0 ? result : undefined;
    },
    [illustrationData, sections]
  );

  /**
   * Extract moments for a section via AI
   */
  const extractMoments = useCallback(
    async (sectionId: string, momentDensity?: MomentDensity): Promise<SectionMoment[] | null> => {
      // Find section
      const sectionIndex = sections.findIndex((s) => s.id === sectionId);
      const section = sections[sectionIndex];

      if (!section) {
        logger.error('[useSectionMoments] Section not found', {
          context: 'useSectionMoments.extractMoments',
          metadata: { sectionId },
        });
        return null;
      }

      const content = section.selectedDraft?.content;
      if (!content) {
        logger.warn('[useSectionMoments] Section has no content', {
          context: 'useSectionMoments.extractMoments',
          metadata: { sectionId },
        });
        setErrorsMap((prev) => ({
          ...prev,
          [sectionId]: t('illustration.errors.noSectionContent', 'Section has no content'),
        }));
        return null;
      }

      // Clear error and set extracting state
      setErrorsMap((prev) => {
        const next = { ...prev };
        delete next[sectionId];
        return next;
      });
      setExtractingMap((prev) => ({ ...prev, [sectionId]: true }));

      try {
        // Decouple old moment-image assignments before re-extraction
        // This nulls moment_id in sys_jobs_export so old images become "free"
        const existingMoments = getMoments(sectionId);
        if (existingMoments.length > 0) {
          const oldMomentIds = existingMoments.map((m) => m.id);
          try {
            await apiFetch('/api/images/decouple', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ bookId, momentIds: oldMomentIds }),
            });
            logger.info('[useSectionMoments] Decoupled old moment-image assignments', {
              context: 'useSectionMoments.extractMoments',
              metadata: { sectionId, decoupledMomentIds: oldMomentIds },
            });
          } catch (decoupleError) {
            // Non-fatal: log but continue with extraction
            logger.warn('[useSectionMoments] Failed to decouple old images (non-fatal)', {
              context: 'useSectionMoments.extractMoments',
              metadata: { sectionId, error: String(decoupleError) },
            });
          }
        }

        logger.info('[useSectionMoments] Extracting moments', {
          context: 'useSectionMoments.extractMoments',
          metadata: { sectionId, sectionTitle: section.name },
        });

        // Build cross-section context (sections before current)
        const previousSections = buildPreviousSections(sectionIndex);

        // Call extraction API via Realtime job pipeline
        const { data: extractData, quotaInfo: extractQuotaInfo } = await postViaJobPipeline<{
          moments?: SectionMoment[];
          locations?: Record<string, SceneLocation>;
        }>(
          `${API_ENDPOINTS.ILLUSTRATION_EXTRACT_SECTION_MOMENTS}/initiate`,
          {
            bookId,
            sectionId,
            section: {
              title: section.name,
              content,
            },
            sectionIndex,
            totalSections: sections.length,
            characters,
            storyTitle,
            momentDensity,
            previousSections,
          },
          { context: 'useSectionMoments.extractMoments' }
        );

        const moments: SectionMoment[] = extractData?.moments || [];
        const newLocations: Record<string, SceneLocation> = extractData?.locations || {};

        if (!isMounted.current) return null;

        // Save to illustration data — only send the affected section, not all sections.
        // Server merges by section key: { ...db.sections, ...update.sections }
        // Also merge locations: { ...db.illustration.locations, ...newLocations }
        const sectionIllustration: SectionIllustration = {
          moments,
          extractedAt: new Date().toISOString(),
        };

        await saveIllustrationData({
          sections: {
            [sectionId]: sectionIllustration,
          },
          // Merge new locations into the central store (preserving existing ones).
          // The server handles merging by key: { ...db.locations, ...newLocations }
          ...(Object.keys(newLocations).length > 0 && { locations: newLocations }),
        });

        // Show success toast with quota info
        if (extractQuotaInfo?.creditsUsed) {
          toast.successWithQuota(
            t('illustration.momentsExtracted', '{{count}} moments found', {
              count: moments.length,
            }),
            { creditsUsed: extractQuotaInfo.creditsUsed, creditsRemaining: 0 }
          );
        } else {
          toast.success(
            t('illustration.momentsExtracted', '{{count}} moments found', {
              count: moments.length,
            })
          );
        }

        logger.info('[useSectionMoments] Moments extracted and saved', {
          context: 'useSectionMoments.extractMoments',
          metadata: {
            sectionId,
            momentCount: moments.length,
            momentTitles: moments.map((m) => m.title),
          },
        });

        return moments;
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Failed to extract moments';

        logger.error('[useSectionMoments] Extraction failed', {
          context: 'useSectionMoments.extractMoments',
          metadata: { sectionId, error: errorMessage },
        });

        if (isMounted.current) {
          setErrorsMap((prev) => ({
            ...prev,
            [sectionId]: t('illustration.errors.momentExtractionFailed', 'Could not extract moments'),
          }));
        }

        return null;
      } finally {
        if (isMounted.current) {
          setExtractingMap((prev) => ({ ...prev, [sectionId]: false }));
        }
      }
    },
    [
      bookId,
      sections,
      characters,
      storyTitle,
      saveIllustrationData,
      getMoments,
      buildPreviousSections,
      t,
      toast,
    ]
  );

  /**
   * Update a single moment's image data after generation.
   * Uses targeted momentUpdate — no stale state reads, fully race-condition-safe.
   */
  const updateMomentImage = useCallback(
    async (
      sectionId: string,
      momentId: string,
      imageData: NonNullable<SectionMoment['image']>
    ): Promise<void> => {
      await saveIllustrationData({
        momentUpdate: { sectionId, momentId, image: imageData },
      });

      logger.info('[useSectionMoments] Moment image updated (targeted)', {
        context: 'useSectionMoments.updateMomentImage',
        metadata: { sectionId, momentId },
      });
    },
    [saveIllustrationData]
  );

  /**
   * Update a single moment's optimized prompt after preprocessing.
   * Uses targeted momentUpdate — no stale state reads, fully race-condition-safe.
   */
  const updateMomentOptimizedPrompt = useCallback(
    async (
      sectionId: string,
      momentId: string,
      optimizedPrompt: string
    ): Promise<void> => {
      await saveIllustrationData({
        momentUpdate: { sectionId, momentId, optimizedPrompt },
      });

      logger.info('[useSectionMoments] Moment optimized prompt saved (targeted)', {
        context: 'useSectionMoments.updateMomentOptimizedPrompt',
        metadata: { sectionId, momentId, promptLength: optimizedPrompt.length },
      });
    },
    [saveIllustrationData]
  );

  /**
   * Update arbitrary editable moment fields (description, mood, visualElements, cameraPerspective, sceneLocationId).
   * Uses targeted momentUpdate — race-condition-safe.
   */
  const updateMomentFields = useCallback(
    async (
      sectionId: string,
      momentId: string,
      fields: Partial<Pick<SectionMoment, 'description' | 'mood' | 'visualElements' | 'cameraPerspective' | 'sceneLocationId'>>
    ): Promise<void> => {
      await saveIllustrationData({
        momentUpdate: { sectionId, momentId, ...fields },
      });

      logger.info('[useSectionMoments] Moment fields updated (targeted)', {
        context: 'useSectionMoments.updateMomentFields',
        metadata: { sectionId, momentId, fields: Object.keys(fields) },
      });
    },
    [saveIllustrationData]
  );

  /**
   * Add a manually created moment to a section.
   * Reads current section from illustrationData, adds new moment, sends only that section.
   */
  const addManualMoment = useCallback(
    async (
      sectionId: string,
      title: string,
      description: string
    ): Promise<SectionMoment | null> => {
      const sectionData = illustrationData?.sections?.[sectionId];

      // Create new moment
      const newMoment: SectionMoment = {
        id: crypto.randomUUID(),
        title,
        description,
        source: 'manual',
      };

      let updatedSectionIllustration: SectionIllustration;

      if (sectionData && 'moments' in sectionData) {
        updatedSectionIllustration = {
          ...sectionData,
          moments: [...sectionData.moments, newMoment],
        };
      } else {
        updatedSectionIllustration = {
          moments: [newMoment],
          extractedAt: new Date().toISOString(),
        };
      }

      try {
        // Only send the affected section — server merges by section key
        await saveIllustrationData({
          sections: {
            [sectionId]: updatedSectionIllustration,
          },
        });

        logger.info('[useSectionMoments] Manual moment added', {
          context: 'useSectionMoments.addManualMoment',
          metadata: { sectionId, momentId: newMoment.id, title },
        });

        return newMoment;
      } catch (error) {
        logger.error('[useSectionMoments] Failed to add manual moment', {
          context: 'useSectionMoments.addManualMoment',
          metadata: { sectionId, error: String(error) },
        });
        return null;
      }
    },
    [illustrationData, saveIllustrationData]
  );

  /**
   * Add a moment to a section that already references an existing image
   * (storagePath/imageUrl from the user's library). Mirrors `addManualMoment`
   * but pre-fills the `image` field so the moment is immediately renderable
   * without a separate generation step.
   */
  const addMomentFromImage = useCallback(
    async (
      sectionId: string,
      imageData: {
        storagePath: string;
        imageUrl: string;
        prompt: string;
        generatedAt: string;
        aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
      }
    ): Promise<SectionMoment | null> => {
      const sectionData = illustrationData?.sections?.[sectionId];
      const titleSeed = imageData.prompt.trim().slice(0, 60);

      const newMoment: SectionMoment = {
        id: crypto.randomUUID(),
        title: titleSeed || 'Library image',
        description: imageData.prompt || titleSeed || 'Library image',
        source: 'manual',
        ...(imageData.aspectRatio ? { aspectRatio: imageData.aspectRatio } : {}),
        image: {
          storagePath: imageData.storagePath,
          imageUrl: imageData.imageUrl,
          prompt: imageData.prompt,
          generatedAt: imageData.generatedAt,
          ...(imageData.aspectRatio ? { aspectRatio: imageData.aspectRatio } : {}),
        },
      };

      let updatedSectionIllustration: SectionIllustration;

      if (sectionData && 'moments' in sectionData) {
        updatedSectionIllustration = {
          ...sectionData,
          moments: [...sectionData.moments, newMoment],
        };
      } else {
        updatedSectionIllustration = {
          moments: [newMoment],
          extractedAt: new Date().toISOString(),
        };
      }

      try {
        await saveIllustrationData({
          sections: {
            [sectionId]: updatedSectionIllustration,
          },
        });

        logger.info('[useSectionMoments] Moment from library image added', {
          context: 'useSectionMoments.addMomentFromImage',
          metadata: { sectionId, momentId: newMoment.id, storagePath: imageData.storagePath },
        });

        return newMoment;
      } catch (error) {
        logger.error('[useSectionMoments] Failed to add moment from image', {
          context: 'useSectionMoments.addMomentFromImage',
          metadata: { sectionId, error: String(error) },
        });
        return null;
      }
    },
    [illustrationData, saveIllustrationData]
  );

  /**
   * Discover a new moment via AI that fills a narrative gap.
   * Calls the discover API, then inserts the returned moment at the correct position
   * based on its anchorContext (text positioning).
   */
  const discoverMoment = useCallback(
    async (sectionId: string): Promise<SectionMoment | null> => {
      const section = sections.find((s) => s.id === sectionId);
      if (!section) {
        logger.error('[useSectionMoments] Section not found for discover', {
          context: 'useSectionMoments.discoverMoment',
          metadata: { sectionId },
        });
        return null;
      }

      const content = section.selectedDraft?.content;
      if (!content) {
        toast.error(t('export.noContentForDiscovery', 'Section has no content to analyze'));
        return null;
      }

      // Set discovering state
      if (isMounted.current) {
        setDiscoveringMap((prev) => ({ ...prev, [sectionId]: true }));
        setErrorsMap((prev) => {
          const next = { ...prev };
          delete next[sectionId];
          return next;
        });
      }

      try {
        // Get existing moments for gap analysis
        const existingMoments = getMoments(sectionId).map((m) => ({
          title: m.title,
          description: m.description,
          ...(m.anchorContext && { anchorContext: m.anchorContext }),
        }));

        // Build cross-section context (all other sections)
        const sectionIndex = sections.findIndex((s) => s.id === sectionId);
        const previousSections = buildPreviousSections(sectionIndex, false);

        // Call discover API via Realtime job pipeline
        const { data: discoverData, quotaInfo: discoverQuotaInfo } = await postViaJobPipeline<{
          moment?: SectionMoment | null;
          location?: SceneLocation;
        }>(
          `${API_ENDPOINTS.ILLUSTRATION_DISCOVER_SECTION_MOMENT}/initiate`,
          {
            bookId,
            sectionId,
            section: { title: section.name, content },
            existingMoments,
            characters,
            storyTitle,
            previousSections,
            sectionIndex: sectionIndex >= 0 ? sectionIndex : undefined,
          },
          { context: 'useSectionMoments.discoverMoment' }
        );

        if (!discoverData?.moment) {
          toast.info(t('export.noNewMomentFound', 'No additional moment found for this section'));
          return null;
        }

        const newMoment = discoverData.moment;
        const newLocation = discoverData.location;

        // Determine insertion position based on anchorContext
        const sectionData = illustrationData?.sections?.[sectionId];
        const currentMoments = (sectionData && 'moments' in sectionData) ? sectionData.moments : [];

        const insertIndex = findInsertionIndex(newMoment, currentMoments, content);

        // Insert at the correct position
        const updatedMoments = [...currentMoments];
        updatedMoments.splice(insertIndex, 0, newMoment);

        const updatedSectionIllustration: SectionIllustration = {
          ...(sectionData && 'moments' in sectionData ? sectionData : {}),
          moments: updatedMoments,
          extractedAt: sectionData && 'extractedAt' in sectionData
            ? sectionData.extractedAt
            : new Date().toISOString(),
        };

        await saveIllustrationData({
          sections: {
            [sectionId]: updatedSectionIllustration,
          },
          // Merge new location into the central store if the moment has one
          ...(newLocation && { locations: { [newLocation.id]: newLocation } }),
        });

        // Show success toast with quota info
        if (discoverQuotaInfo?.creditsUsed) {
          toast.successWithQuota(
            t('export.momentDiscovered', 'New moment discovered: "{{title}}"', { title: newMoment.title }),
            { creditsUsed: discoverQuotaInfo.creditsUsed, creditsRemaining: 0 }
          );
        } else {
          toast.success(
            t('export.momentDiscovered', 'New moment discovered: "{{title}}"', { title: newMoment.title })
          );
        }

        logger.info('[useSectionMoments] Moment discovered and inserted', {
          context: 'useSectionMoments.discoverMoment',
          metadata: {
            sectionId,
            momentId: newMoment.id,
            title: newMoment.title,
            insertIndex,
            totalMoments: updatedMoments.length,
          },
        });

        return newMoment;
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        logger.error('[useSectionMoments] Failed to discover moment', {
          context: 'useSectionMoments.discoverMoment',
          metadata: { sectionId, error: errorMsg },
        });

        if (isMounted.current) {
          setErrorsMap((prev) => ({ ...prev, [sectionId]: errorMsg }));
        }
        toast.error(t('export.discoverMomentFailed', 'Failed to discover moment'));
        return null;
      } finally {
        if (isMounted.current) {
          setDiscoveringMap((prev) => ({ ...prev, [sectionId]: false }));
        }
      }
    },
    [bookId, sections, characters, storyTitle, illustrationData, saveIllustrationData, getMoments, buildPreviousSections, t, toast]
  );

  /**
   * Check if discovery is in progress for a section
   */
  const isDiscovering = useCallback(
    (sectionId: string): boolean => {
      return discoveringMap[sectionId] || false;
    },
    [discoveringMap]
  );

  /**
   * Delete a moment from a section.
   * Sends only the affected section — server merges by section key.
   */
  const deleteMoment = useCallback(
    async (sectionId: string, momentId: string): Promise<void> => {
      const sectionData = illustrationData?.sections?.[sectionId];

      if (!sectionData || !('moments' in sectionData)) {
        logger.warn('[useSectionMoments] Section data not found for delete', {
          context: 'useSectionMoments.deleteMoment',
          metadata: { sectionId, momentId },
        });
        return;
      }

      const updatedMoments = sectionData.moments.filter((m) => m.id !== momentId);

      const updatedSectionIllustration: SectionIllustration = {
        ...sectionData,
        moments: updatedMoments,
      };

      // Only send the affected section — server merges by section key
      await saveIllustrationData({
        sections: {
          [sectionId]: updatedSectionIllustration,
        },
      });

      logger.info('[useSectionMoments] Moment deleted', {
        context: 'useSectionMoments.deleteMoment',
        metadata: { sectionId, momentId },
      });
    },
    [illustrationData, saveIllustrationData]
  );

  /**
   * Update a moment's title and description.
   * Uses targeted momentUpdate — no stale state reads, fully race-condition-safe.
   */
  const updateMomentText = useCallback(
    async (
      sectionId: string,
      momentId: string,
      title: string,
      description: string
    ): Promise<void> => {
      await saveIllustrationData({
        momentUpdate: { sectionId, momentId, title, description },
      });

      logger.info('[useSectionMoments] Moment text updated (targeted)', {
        context: 'useSectionMoments.updateMomentText',
        metadata: { sectionId, momentId },
      });
    },
    [saveIllustrationData]
  );

  /**
   * Update a location in the central locations store (e.g. add pinned elements).
   * Uses locationUpdate — atomically merges into illustration.locations.
   */
  const updateLocation = useCallback(
    async (locationId: string, location: SceneLocation): Promise<void> => {
      await saveIllustrationData({
        locationUpdate: { id: locationId, location },
      });

      logger.info('[useSectionMoments] Location updated in central store', {
        context: 'useSectionMoments.updateLocation',
        metadata: { locationId },
      });
    },
    [saveIllustrationData]
  );

  /**
   * Reassign a moment to a different location via LLM analysis.
   * Returns the recommendation (with reasoning) for the UI to display.
   * The user must confirm before applying via applyReassignment().
   */
  const reassignMomentLocation = useCallback(
    async (
      sectionId: string,
      momentId: string,
      sectionContent: string,
      storyTitle: string,
    ): Promise<ReassignMomentLocationResult | null> => {
      const moment = getMoments(sectionId).find((m) => m.id === momentId);
      if (!moment) {
        logger.error('[useSectionMoments] Moment not found for reassignment', {
          context: 'useSectionMoments.reassignMomentLocation',
          metadata: { sectionId, momentId },
        });
        return null;
      }

      const currentLocation = getSceneLocation(moment, illustrationData?.locations);
      if (!currentLocation) {
        logger.error('[useSectionMoments] Moment has no location to reassign from', {
          context: 'useSectionMoments.reassignMomentLocation',
          metadata: { sectionId, momentId },
        });
        return null;
      }

      // Collect all available locations
      const availableLocations = Object.values(illustrationData?.locations || {});

      setReassigningMap((prev) => ({ ...prev, [momentId]: true }));

      try {
        const { data: reassignData, quotaInfo: reassignQuotaInfo } = await postViaJobPipeline<{
          reassignment?: ReassignMomentLocationResult | null;
        }>(
          `${API_ENDPOINTS.ILLUSTRATION_REASSIGN_MOMENT_LOCATION}/initiate`,
          {
            bookId,
            sectionId,
            moment: {
              id: moment.id,
              title: moment.title,
              description: moment.description,
              cameraPerspective: moment.cameraPerspective,
              mood: moment.mood,
            },
            currentLocation,
            availableLocations,
            sectionContent,
            storyTitle,
          },
          { context: 'useSectionMoments.reassignMomentLocation' }
        );

        const reassignment = reassignData?.reassignment;
        if (!reassignment) {
          toast.error(t('illustration.reassignFailed', 'Could not analyze location'));
          return null;
        }

        if (reassignQuotaInfo?.creditsUsed) {
          toast.successWithQuota(
            t('illustration.reassignAnalyzed', 'Location analysis complete'),
            { creditsUsed: reassignQuotaInfo.creditsUsed, creditsRemaining: 0 },
          );
        }

        logger.info('[useSectionMoments] Moment location reassignment analyzed', {
          context: 'useSectionMoments.reassignMomentLocation',
          metadata: {
            sectionId,
            momentId,
            recommendation: reassignment.recommendation,
          },
        });

        return reassignment;
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : String(error);
        logger.error('[useSectionMoments] Failed to analyze moment location', {
          context: 'useSectionMoments.reassignMomentLocation',
          metadata: { sectionId, momentId, error: errorMsg },
        });
        toast.error(t('illustration.reassignFailed', 'Could not analyze location'));
        return null;
      } finally {
        if (isMounted.current) {
          setReassigningMap((prev) => ({ ...prev, [momentId]: false }));
        }
      }
    },
    [bookId, illustrationData, getMoments, t, toast]
  );

  /**
   * Apply a reassignment recommendation (after user confirms).
   * Updates the moment's sceneLocationId and optionally creates a new location.
   */
  const applyReassignment = useCallback(
    async (
      sectionId: string,
      momentId: string,
      reassignment: ReassignMomentLocationResult,
    ): Promise<void> => {
      if (reassignment.recommendation === 'keep') return;

      const updates: IllustrationSavePayload = {};

      if (reassignment.recommendation === 'new' && reassignment.newLocation) {
        // Create new location in the central store
        updates.locations = { [reassignment.newLocation.id]: reassignment.newLocation };
      }

      // Update the moment's sceneLocationId (and cameraPerspective if suggested)
      const newLocationId = reassignment.recommendation === 'new'
        ? reassignment.newLocation?.id
        : reassignment.locationId;

      if (!newLocationId) {
        logger.error('[useSectionMoments] No target location ID for reassignment', {
          context: 'useSectionMoments.applyReassignment',
          metadata: { sectionId, momentId, recommendation: reassignment.recommendation },
        });
        return;
      }

      updates.momentUpdate = {
        sectionId,
        momentId,
        sceneLocationId: newLocationId,
        ...(reassignment.cameraPerspective && { cameraPerspective: reassignment.cameraPerspective }),
      };

      await saveIllustrationData(updates);

      // Clear the optimized prompt since the location changed
      await saveIllustrationData({
        momentUpdate: { sectionId, momentId, optimizedPrompt: '' },
      });

      toast.success(
        t('illustration.reassignApplied', 'Location reassigned successfully'),
      );

      logger.info('[useSectionMoments] Moment location reassignment applied', {
        context: 'useSectionMoments.applyReassignment',
        metadata: { sectionId, momentId, newLocationId },
      });
    },
    [saveIllustrationData, t, toast]
  );

  /**
   * Check if reassignment is in progress for a moment
   */
  const isReassigning = useCallback(
    (momentId: string): boolean => {
      return reassigningMap[momentId] || false;
    },
    [reassigningMap]
  );

  /**
   * Check if extraction is in progress for a section
   */
  const isExtracting = useCallback(
    (sectionId: string): boolean => {
      return extractingMap[sectionId] || false;
    },
    [extractingMap]
  );

  /**
   * Get error for a section
   */
  const getError = useCallback(
    (sectionId: string): string | undefined => {
      return errorsMap[sectionId];
    },
    [errorsMap]
  );

  /**
   * Clear error for a section
   */
  const clearError = useCallback((sectionId: string) => {
    setErrorsMap((prev) => {
      const next = { ...prev };
      delete next[sectionId];
      return next;
    });
  }, []);

  /**
   * Get list of section IDs that have moments
   */
  const sectionsWithMoments = Object.entries(illustrationData?.sections || {})
    .filter(([, data]) => 'moments' in data && data.moments.length > 0)
    .map(([sectionId]) => sectionId);

  return {
    getMoments,
    extractMoments,
    updateMomentImage,
    updateMomentOptimizedPrompt,
    updateMomentFields,
    addManualMoment,
    addMomentFromImage,
    discoverMoment,
    isDiscovering,
    deleteMoment,
    updateMomentText,
    updateLocation,
    reassignMomentLocation,
    applyReassignment,
    isReassigning,
    isExtracting,
    getError,
    clearError,
    sectionsWithMoments,
  };
}

// ============================================
// HELPERS
// ============================================

/**
 * Determine the correct insertion index for a new moment based on its anchorContext.
 * Compares the new moment's text position against existing moments' positions.
 * Falls back to appending at the end if no anchorContext is available.
 */
function findInsertionIndex(
  newMoment: SectionMoment,
  existingMoments: SectionMoment[],
  sectionContent: string
): number {
  // If no anchorContext, append at end
  if (!newMoment.anchorContext?.end) {
    return existingMoments.length;
  }

  // Find character position of the new moment's end anchor
  const newMomentPosition = findAnchorPosition(sectionContent, newMoment.anchorContext.end);
  if (!newMomentPosition) {
    return existingMoments.length;
  }

  // Find positions of all existing moments
  for (let i = 0; i < existingMoments.length; i++) {
    const existing = existingMoments[i];
    if (!existing.anchorContext?.end) continue;

    const existingPosition = findAnchorPosition(sectionContent, existing.anchorContext.end);
    if (existingPosition && newMomentPosition.position < existingPosition.position) {
      return i; // Insert before this moment
    }
  }

  // New moment comes after all existing moments
  return existingMoments.length;
}
