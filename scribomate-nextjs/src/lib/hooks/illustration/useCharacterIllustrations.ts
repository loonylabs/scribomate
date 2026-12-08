/**
 * useCharacterIllustrations Hook
 *
 * Manages multi-character illustration workflow including:
 * - Character extraction from story content
 * - Per-character image generation with job tracking
 * - Support for multiple workflows (Story Spark, Whiteboard, Book Creator)
 *
 * @since Multi-Character Feature v1.0
 */

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { v4 as uuidv4 } from 'uuid';
import { createClient } from '@/lib/supabase/client';
import { apiClient } from '@/lib/services/api.client';
import { API_ENDPOINTS } from '@/config/api.endpoints';
import { postViaJobPipeline } from '@/lib/services/runLLMJob';
import { runCharacterExtractionPipeline } from '@/lib/services/runCharacterExtractionPipeline';
import { logger } from '@/lib/logging';
import { useToast } from '@/lib/hooks/useToast';
import { useInsufficientCreditsToast } from '@/lib/hooks/useInsufficientCreditsToast';
import { InsufficientCreditsError } from '@/lib/api/parseApiError';
import type { QuotaInfo } from '@/lib/contexts/ToastContext';
import { getEstimatedTTICredits } from '@/lib/tti/ttiQuota';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { IllustrationCharacter, CharacterVisualDetails, CharacterImage, VariantRender } from '@/shared/types/tti.character.types';
import type { IllustrationData } from '@/shared/types/tti.types';
import type { Locale } from '@/lib/ai/schemas/types';
import { useBookCharacters } from '@/lib/hooks/useBookCharacters';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Export job status type
 */
export type ExportStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';

/**
 * Character image export job
 */
export interface CharacterImageJob {
  id: string;
  characterId: string;
  bookId: string;
  userId: string;
  status: ExportStatus;
  fileUrl?: string;
  prompt?: string;
  errorMessage?: string;
  creditsDeducted?: number;
  createdAt: string;
  completedAt?: string;
}

/**
 * Character with runtime status — the flattened UI-facing shape returned by
 * `useCharacterIllustrations`. Since the variant model, the hook computes the legacy
 * top-level fields (`name`, `gender`, `species`, `visualDescription`,
 * `image`, `details`, …) from the canonical entity data plus the active
 * render (`defaultRender` or `variantRenders[activeVariantId]`). UI consumers
 * can keep reading these fields without caring about the split.
 */
export interface CharacterWithStatus extends IllustrationCharacter {
  isGenerating: boolean;
  error?: string;
  /**
   * World-global link for the UI's "Open in World-Editor" deep-link
   * button. Pulled from the entity join, undefined if the character has no
   * world association.
   */
  entityWorldId?: string;
  /**
   * Per-field provenance — key is present only when it either comes
   * from the entity base or is overridden for this book. Populated when
   * `useBookCharacters({ includeProvenance: true })` is active. Also
   * distinguishes `variant-override` from `book-override`.
   */
  _source?: Partial<Record<string, 'entity' | 'book-override' | 'variant-override'>>;
  /**
   * Book-scoped variant definitions for this character (mirrored from
   * `cnt_book_entities.variants[]`). The UI reads this to render the
   * variant-picker; writes go through the hook's `createCharacterVariant` /
   * `updateCharacterVariant` / `deleteCharacterVariant` methods which call
   * the `PATCH /api/books/[bookId]/characters/[entityId]/variants` route.
   */
  variants?: Array<{
    id: string;
    name: string;
    details?: CharacterVisualDetails;
    visualDescriptionPrompt?: string;
    visualDescriptionPromptEnglish?: string;
    voiceOverride?: { voice: string; stylePromptHint?: string };
  }>;
  /**
   * Backwards compatibility — computed read-only fields populated by the hook's flattening
   * step from entity base + book-override + active variant/default render.
   * Safe for display; do NOT write to these directly — use the hook's
   * mutation methods which route writes to the correct layer.
   */
  name: string;
  gender?: 'male' | 'female' | 'nonbinary' | 'unknown';
  species?: string;
  visualDescription?: string;
  visualDescriptionEnglish?: string;
  optimizedPrompt?: string;
  image?: CharacterImage;
  details?: CharacterVisualDetails;
  /**
   * Schema split: persona-domain fields, surfaced by the hook from
   * entity-merge for the CharacterMetadataModal "Persönlichkeit" (personality) tab.
   * Read from `data.persona.traits` and `data.persona.speakingStyle`
   * via loadBookCharacterDetails.
   */
  traits?: string[];
  speakingStyle?: string;
  /**
   * Schema split: rich Story-Domain prose seed from entity-root
   * `description`. Written by the Persona-extract pipeline, used by
   * Section-Writing + the CharacterMetadataModal "Persönlichkeit"-tab.
   */
  description?: string;
  /**
   * Entity-level voice config from `cnt_entities.voice_config`. Passed
   * through so the CharacterMetadataModal can display + edit the
   * `voicePhrase` (the stable per-character TTS anchor). Full object
   * preserved so the save callback can do a safe read-modify-write.
   */
  voiceConfig?: CharacterDetail['voiceConfig'];
}

interface UseCharacterIllustrationsParams {
  bookId: string;
  bookLanguage?: Locale;
  /** Source workflow for character attribution */
  source: 'mira-cards' | 'whiteboard' | 'book-creator';
  /** Existing illustration data from book_data */
  illustration: IllustrationData | null;
  /** Callback to save illustration data */
  saveIllustrationData: (updates: Partial<IllustrationData>) => Promise<void>;
  /** Optional style reference image IDs (max 1) */
  styleReferenceIds?: string[];
  /** Optional: world ID for shared entity-level character images (series books) */
  worldId?: string;
}

/**
 * Image data for swapping
 */
export interface CharacterImageSwapData {
  storagePath: string;
  imageUrl: string;
  prompt: string;
  generatedAt: string;
}

/** Result of a delete attempt */
export interface DeleteImageResult {
  success: boolean;
  /** If blocked because base has variants */
  hasVariants?: boolean;
  variantCount?: number;
}

/** Data for creating a character image variant (formerly outfitId, now variantId) */
export interface CreateCharacterVariantData {
  sourceImageStoragePath: string;
  variationPrompt: string;
  variantId?: string;
  ttiModel?: string;
}

export interface UseCharacterIllustrationsReturn {
  /** Characters with runtime status (generating, error) */
  characters: CharacterWithStatus[];
  /** Is extracting characters from story (true while either visual or persona phase is running). */
  isExtracting: boolean;
  /** Phase 1 of the extraction pipeline — visual extraction is running. */
  isExtractingVisual: boolean;
  /** Phase 2 of the extraction pipeline — persona refine (Pass-2) is running. */
  isRefiningPersona: boolean;
  /** Is any character image generating */
  isAnyGenerating: boolean;
  /** Extract characters from story content */
  extractCharacters: (params: {
    storyTitle: string;
    premise: string;
    sections: Array<{ title: string; content: string }>;
    mainCharacter?: { name: string; description?: string; traits?: string[]; species?: string; gender?: string; appearance?: string };
    supportingCharacters?: Array<{ name: string; role: string; species?: string; gender?: string; appearance?: string }>;
    existingCharacters?: Array<{
      id: string;
      name: string;
      description?: string;
      traits?: string[];
    }>;
    conversationContext?: string;
  }) => Promise<IllustrationCharacter[]>;
  /** Generate image for a specific character */
  generateCharacterImage: (characterId: string, ttiModel?: string) => Promise<void>;
  /** Regenerate image for a character */
  regenerateCharacterImage: (characterId: string, ttiModel?: string, skipIdentityReference?: boolean) => Promise<void>;
  /**
   * Regenerate only the optimized TTI prompt for a render (no TTI call).
   * `variantId` undefined targets the character's defaultRender. Persists
   * the result to the matching `variantRenders[id].optimizedPrompt` or
   * `defaultRender.optimizedPrompt` slot.
   *
   * Renamed from `regenerateOutfitPrompt`.
   */
  regenerateVariantRenderPrompt: (characterId: string, variantId: string | undefined) => Promise<{ success: boolean; prompt?: string }>;
  /**
   * Create an image variant (source image + prompt → new image) of an
   * existing character image. Renamed from `createCharacterVariant` to
   * disambiguate from the character-appearance variant (outfit) flow.
   */
  createCharacterImageVariant: (characterId: string, data: CreateCharacterVariantData) => Promise<void>;
  /** Check if a specific character image is currently generating */
  isCharacterGenerating: (characterId: string) => boolean;
  /** Swap image for a character (select from history) */
  swapCharacterImage: (characterId: string, imageData: CharacterImageSwapData, targetVariantId?: string) => Promise<void>;
  /** Delete image for a character */
  deleteCharacterImage: (characterId: string) => Promise<DeleteImageResult>;
  /** Clear error for a character */
  clearError: (characterId: string) => void;
  /**
   * Create a new character-appearance variant (was: `createCharacterOutfit`).
   * Writes the definition to `cnt_book_entities.variants[]` via the /variants
   * PATCH route, then sets it as the active variant and initialises an empty
   * `variantRenders[newId]` slot in the illustration overlay.
   */
  createCharacterVariant: (characterId: string, name: string, details?: Partial<CharacterVisualDetails>, description?: string) => Promise<string | null>;
  /** Delete a character-appearance variant (was: `deleteCharacterOutfit`). */
  deleteCharacterVariant: (characterId: string, variantId: string) => Promise<void>;
  /**
   * Select the active variant for a character. Pass `null` to clear the
   * selection and render the default (base entity) again.
   */
  selectCharacterVariant: (characterId: string, variantId: string | null) => Promise<void>;
  /**
   * Update a character-variant definition (name, details, prompts). Shallow-
   * merges onto the existing variant in `cnt_book_entities.variants[]`.
   */
  updateCharacterVariant: (characterId: string, variantId: string, patch: {
    name?: string;
    details?: Partial<CharacterVisualDetails>;
    visualDescriptionPrompt?: string;
    visualDescriptionPromptEnglish?: string;
  }) => Promise<void>;
  /**
   * Update a character's structured details and/or visual description.
   *
   * Dual-write: the legacy illustration-side state (`book_data.illustration
   * .characters[i].details` + outfit mirror) is still written for backwards
   * compat, but when the character carries an `entityId` (every entity-backed
   * character does) we additionally PATCH the canonical `cnt_entities.data` via
   * `/api/books/[bookId]/characters/[entityId]/base`. The next read through
   * `loadBookCharacterDetails` then reflects the entity state consistently.
   *
   * The `gender` / `species` fields are Entity-only — they do not live in
   * `CharacterVisualDetails`. Pass them at the top level of `updates`.
   */
  updateCharacterDetails: (characterId: string, updates: {
    details?: Partial<CharacterVisualDetails>;
    visualDescription?: string;
    // Entity-base fields (routed to /base endpoint only)
    gender?: 'male' | 'female' | 'nonbinary' | 'unknown';
    species?: string;
  }) => Promise<void>;
  /**
   * Update BOOK-SCOPED override — writes to `cnt_book_entities.overrides`,
   * does NOT touch the global entity.data. Use when the character should
   * look/behave differently in THIS book only (e.g. spin-off with a younger
   * version of the same character).
   *
   * Empty string / empty array / null in a patch value removes that override
   * key, letting the entity-base shine through again.
   */
  updateCharacterBookOverride: (characterId: string, patch: {
    gender?: 'male' | 'female' | 'nonbinary' | 'unknown' | null;
    species?: string | null;
    appearance?: string | null;
    clothing?: string | null;
    distinctiveFeatures?: string | null;
    age?: string | null;
    bodyType?: string | null;
    heightCategory?: string | null;
    traits?: string[] | null;
    description?: string | null;
  }) => Promise<void>;
  /**
   * Update the voice phrase in `cnt_entities.voice_config.voicePhrase[locale]`.
   * Does a safe read-modify-write so `voiceName` and other config fields are preserved.
   */
  updateCharacterVoicePhrase: (characterId: string, locale: string, phrase: string) => Promise<void>;
  /** Mark an outfit's details as reviewed by the user (clears the review-before-generate intercept) */
  /** Renamed from `markOutfitDetailsReviewed`. Pass undefined to no-op on default render. */
  markVariantDetailsReviewed: (characterId: string, variantId: string | undefined) => Promise<void>;
  /** Estimated credits per image */
  estimatedCredits: number;
  /** Get primary character (protagonist) */
  primaryCharacter: IllustrationCharacter | null;
  /** Check if has any characters */
  hasCharacters: boolean;
  /** Force-refetch entity data (e.g. after an external write like voice-phrase generation). */
  refetchCharacters: () => Promise<void>;
}

/**
 * useCharacterIllustrations Hook
 */
export function useCharacterIllustrations({
  bookId,
  bookLanguage = 'de',
  source,
  illustration,
  saveIllustrationData,
  styleReferenceIds,
  worldId,
}: UseCharacterIllustrationsParams): UseCharacterIllustrationsReturn {
  const { t } = useTranslation();
  const toast = useToast();
  const notifyCredits = useInsufficientCreditsToast();

  // Characters state
  const [localCharacters, setLocalCharacters] = useState<IllustrationCharacter[]>([]);
  /**
   * Character-extraction is a two-phase pipeline (visual → persona-pass-2).
   * The phase drives two separate spinner states in the UI so the user
   * understands what's happening. `'idle'` means no pipeline is running.
   */
  const [extractionPhase, setExtractionPhase] = useState<
    'idle' | 'visual' | 'persona'
  >('idle');
  const isExtractingVisual = extractionPhase === 'visual';
  const isRefiningPersona = extractionPhase === 'persona';
  const isExtracting = extractionPhase !== 'idle';

  // Job tracking per character
  const [jobStatuses, setJobStatuses] = useState<Map<string, CharacterImageJob>>(
    new Map()
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Realtime subscriptions
  const realtimeChannels = useRef<Map<string, RealtimeChannel>>(new Map());
  const pollingIntervals = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const fallbackTimeouts = useRef<Map<string, NodeJS.Timeout>>(new Map());
  const subscribingJobs = useRef<Set<string>>(new Set());
  const pollingRetryCounters = useRef<Map<string, number>>(new Map());
  const isMounted = useRef(true);

  // Entity-canonical character data (base + book-override merged). Used
  // both by the render-time join below and by the mutation callbacks (they
  // refetch after a write so the UI shows the fresh value immediately).
  // Hoisted near the top so `refetchEntities` / `entityById` are available
  // in every downstream useCallback without forward-reference issues.
  const { characters: entityCharacters, refetch: refetchEntities } = useBookCharacters(bookId, {
    includeProvenance: true,
  });

  // Precompute entity-by-id map once per render. Safe to redeclare each
  // render — used inside callbacks that receive the latest closure.
  const entityById = new Map<string, NonNullable<typeof entityCharacters> extends (infer U)[] ? U : never>();
  if (entityCharacters) {
    for (const ec of entityCharacters) {
      if (ec.entityId) {
        entityById.set(ec.entityId, ec as unknown as never);
      }
    }
  }

  // CRITICAL: Ref to hold current illustration data for callbacks
  // This prevents stale closure issues in Realtime/Polling callbacks
  // without causing callback recreation (which would break subscriptions)
  const illustrationRef = useRef(illustration);
  illustrationRef.current = illustration;

  /**
   * Refresh signed URLs for all characters and their variant renders
   */
  const refreshCharacterUrls = useCallback(
    async (characters: IllustrationCharacter[]): Promise<IllustrationCharacter[]> => {
      // Collect all render image paths that need refreshing
      const characterPaths: Record<string, string> = {};
      for (const char of characters) {
        // Collect default render image
        if (char.defaultRender?.image?.storagePath) {
          characterPaths[`${char.id}_default`] = char.defaultRender.image.storagePath;
        }
        // Collect variant render images
        if (char.variantRenders) {
          for (const [variantId, render] of Object.entries(char.variantRenders)) {
            if (render?.image?.storagePath) {
              characterPaths[`${char.id}_variant_${variantId}`] = render.image.storagePath;
            }
          }
        }
      }

      // Skip if no paths to refresh
      if (Object.keys(characterPaths).length === 0) {
        return characters;
      }

      try {
        logger.debug('[useCharacterIllustrations] Refreshing character URLs', {
          context: 'useCharacterIllustrations.refreshCharacterUrls',
          metadata: { pathCount: Object.keys(characterPaths).length },
        });

        const response = await apiClient.post(API_ENDPOINTS.TTI_REFRESH_URLS, {
          bookId,
          characterPaths,
        });

        // Post-Big-Bang: route returns `characterRefs: Record<key, MediaRef>`.
        // Store the bare GDrive `fileId` as `imageUrl` — `<GDriveImage src=...>`
        // wraps it via `mediaRefFromProxyUrl` (which accepts bare IDs) and
        // resolves to a blob URL. Zero Railway egress.
        const characterRefs = (response as any).characterRefs || {};
        const refToFileId = (key: string): string | undefined => {
          const r = characterRefs[key];
          return r && typeof r === 'object' && 'fileId' in r ? (r as { fileId: string }).fileId : undefined;
        };

        // Update characters with fresh URLs
        return characters.map((char) => {
          let updatedChar: IllustrationCharacter = { ...char };

          // Update default render image
          const freshDefaultUrl = refToFileId(`${char.id}_default`);
          if (freshDefaultUrl && updatedChar.defaultRender?.image) {
            updatedChar.defaultRender = {
              ...updatedChar.defaultRender,
              image: { ...updatedChar.defaultRender.image, imageUrl: freshDefaultUrl },
            };
          }

          // Update variant render images
          if (updatedChar.variantRenders) {
            const nextRenders: Record<string, VariantRender> = {};
            for (const [variantId, render] of Object.entries(updatedChar.variantRenders)) {
              const freshVariantUrl = refToFileId(`${char.id}_variant_${variantId}`);
              if (freshVariantUrl && render?.image) {
                nextRenders[variantId] = {
                  ...render,
                  image: { ...render.image, imageUrl: freshVariantUrl },
                };
              } else {
                nextRenders[variantId] = render;
              }
            }
            updatedChar.variantRenders = nextRenders;
          }

          return updatedChar;
        });
      } catch (error) {
        logger.warn('[useCharacterIllustrations] Failed to refresh character URLs', {
          context: 'useCharacterIllustrations.refreshCharacterUrls',
          metadata: { error: error instanceof Error ? error.message : 'Unknown' },
        });
        return characters;
      }
    },
    [bookId]
  );

  // Sync from illustration data on mount/change and refresh URLs
  // For book-creator with worldId: also load entity-level images for characters without book-level images
  useEffect(() => {
    const loadAndRefresh = async () => {
      if (!illustration?.characters || illustration.characters.length === 0) return;

      let characters = illustration.characters;

      // For series books: load entity-level images for characters without default render images
      if (source === 'book-creator' && worldId) {
        try {
          const response = await apiClient.get(API_ENDPOINTS.WORLD_ENTITIES(worldId));
          const entities = ((response as Record<string, unknown>).entities || []) as Array<{
            id: string;
            imageData?: {
              images: Array<{ storagePath: string; imageUrl: string; prompt: string; generatedAt: string; optimizedPrompt?: string }>;
              activeImageIndex: number;
            } | null;
          }>;

          // Build map of entityId → active image
          const entityImageMap = new Map<string, { storagePath: string; imageUrl: string; prompt: string; generatedAt: string; optimizedPrompt?: string }>();
          for (const entity of entities) {
            if (entity.imageData?.images?.length) {
              const activeIdx = entity.imageData.activeImageIndex ?? 0;
              const activeImage = entity.imageData.images[activeIdx] || entity.imageData.images[0];
              if (activeImage) {
                entityImageMap.set(entity.id, activeImage);
              }
            }
          }

          // Pre-populate characters that have no defaultRender image with entity-level image
          if (entityImageMap.size > 0) {
            characters = characters.map((char) => {
              const hasDefaultRenderImage = !!char.defaultRender?.image;
              const lookupId = char.entityId ?? char.id;
              if (!hasDefaultRenderImage && entityImageMap.has(lookupId)) {
                const entityImage = entityImageMap.get(lookupId)!;
                return {
                  ...char,
                  defaultRender: {
                    ...(char.defaultRender || {}),
                    image: {
                      storagePath: entityImage.storagePath,
                      imageUrl: entityImage.imageUrl,
                      prompt: entityImage.prompt,
                      generatedAt: entityImage.generatedAt,
                    },
                    ...(entityImage.optimizedPrompt && { optimizedPrompt: entityImage.optimizedPrompt }),
                  },
                };
              }
              return char;
            });

            // Save pre-populated characters to book_data so downstream (moments etc.) can use them
            const hasNewImages = characters.some((c, i) => c.defaultRender?.image && !illustration.characters![i]?.defaultRender?.image);
            if (hasNewImages) {
              await saveIllustrationData({ characters });
            }
          }
        } catch (error) {
          logger.warn('[useCharacterIllustrations] Failed to load entity images', {
            context: 'useCharacterIllustrations.loadEntityImages',
            metadata: { worldId, error: error instanceof Error ? error.message : 'Unknown' },
          });
        }
      }

      // Refresh signed URLs for characters with existing images
      const refreshedCharacters = await refreshCharacterUrls(characters);
      setLocalCharacters(refreshedCharacters);
    };

    loadAndRefresh();
  }, [illustration?.characters, refreshCharacterUrls, source, worldId, saveIllustrationData]);

  // When the character list grows (init flow just upserted entities), reload
  // entity data so names/details are visible without a page reload.
  const illustrationCharacterCount = illustration?.characters?.length ?? 0;
  useEffect(() => {
    if (illustrationCharacterCount > 0) {
      void refetchEntities();
    }
  }, [illustrationCharacterCount, refetchEntities]);

  // Cleanup on unmount
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      realtimeChannels.current.forEach((channel) => channel.unsubscribe());
      pollingIntervals.current.forEach((interval) => clearInterval(interval));
      fallbackTimeouts.current.forEach((timeout) => clearTimeout(timeout));
    };
  }, []);

  /**
   * Subscribe to Realtime updates for a character image job
   */
  const subscribeToJob = useCallback(
    (jobId: string, characterId: string) => {
      if (realtimeChannels.current.has(jobId) || subscribingJobs.current.has(jobId))
        return;
      subscribingJobs.current.add(jobId);

      const supabase = createClient();

      const channel = supabase
        .channel(`character_image_job_${jobId}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'sys_jobs_export',
            filter: `id=eq.${jobId}`,
          },
          async (payload) => {
            if (!isMounted.current) return;

            logger.debug('Character image Realtime update', {
              context: 'useCharacterIllustrations',
          // TODO(tech-debt): Type realtime payload properly (requires mapping null→undefined, string→ExportStatus)
              metadata: { status: (payload.new as any)?.status, characterId },
            });

            const updatedJob = payload.new as any;

            const newJobStatus: CharacterImageJob = {
              id: updatedJob.id,
              characterId,
              bookId: updatedJob.book_id,
              userId: updatedJob.user_id,
              status: updatedJob.status,
              fileUrl: updatedJob.file_url,
              prompt: updatedJob.metadata?.image?.prompt,
              errorMessage: updatedJob.error_message,
              creditsDeducted: updatedJob.credits_deducted,
              createdAt: updatedJob.created_at,
              completedAt: updatedJob.completed_at,
            };

            if (!isMounted.current) return;
            setJobStatuses((prev) => new Map(prev).set(characterId, newJobStatus));

            // Handle completion
            if (updatedJob.status === 'COMPLETED') {
              // Update character with image data
              const storagePath = updatedJob.metadata?.image?.storage_path;
              const prompt = updatedJob.metadata?.image?.prompt;
              const optimizedPrompt = updatedJob.metadata?.image?.optimized_prompt;

              // Since the storage refactor, `file_url` is null on completed jobs and the
              // download URL on legacy ones — neither resolves through
              // `<GDriveImage>`. Use the bare GDrive `fileId` from
              // `metadata.storage.id` instead.
              const fileId = updatedJob.metadata?.storage?.id || '';
              if (storagePath && fileId) {
                // Calculate updated characters once (avoid stale closure)
                const imageData = {
                  storagePath,
                  imageUrl: fileId,
                  prompt: prompt || '',
                  generatedAt: updatedJob.completed_at,
                };

                // CRITICAL: Use illustrationRef.current for fresh data!
                // This avoids stale closure issues since the ref always has the latest value
                const currentCharacters = illustrationRef.current?.characters || [];
                const updatedCharacters = currentCharacters.map((char) => {
                  if (char.id !== characterId) return char;

                  // Target variantId (may be undefined → defaultRender). Metadata
                  // key is `variant_id` in new jobs, legacy `outfit_id` preserved for BC.
                  const metadataVariantId =
                    updatedJob?.metadata?.image?.variant_id
                    ?? updatedJob?.metadata?.image?.outfit_id
                    ?? undefined;
                  const targetVariantId = metadataVariantId ?? char.activeVariantId;

                  const updatedChar: IllustrationCharacter = { ...char };

                  if (targetVariantId) {
                    const existingRender = updatedChar.variantRenders?.[targetVariantId] ?? {};
                    updatedChar.variantRenders = {
                      ...(updatedChar.variantRenders || {}),
                      [targetVariantId]: {
                        ...existingRender,
                        image: imageData,
                        ...(optimizedPrompt && { optimizedPrompt }),
                      },
                    };
                  } else {
                    updatedChar.defaultRender = {
                      ...(updatedChar.defaultRender || {}),
                      image: imageData,
                      ...(optimizedPrompt && { optimizedPrompt }),
                    };
                  }

                  return updatedChar;
                });

                // Update local state
                setLocalCharacters(updatedCharacters);

                // Save to illustration data
                if (updatedCharacters.length > 0) {
                  await saveIllustrationData({ characters: updatedCharacters });
                }

                // Show success toast
                if (updatedJob.credits_deducted) {
                  toast.successWithQuota(
                    t('illustration.characterImageGenerated', 'Character image generated'),
                    {
                      creditsUsed: updatedJob.credits_deducted,
                      creditsRemaining: 0,
                    }
                  );
                } else {
                  toast.success(
                    t('illustration.characterImageGenerated', 'Character image generated')
                  );
                }
              }

              // Cleanup subscriptions
              cleanupJobSubscription(characterId, jobId);
            } else if (updatedJob.status === 'ERROR') {
              const errorMsg =
                updatedJob.error_message ||
                t('illustration.errors.characterImageFailed', 'Image generation failed');
              setErrors((prev) => ({ ...prev, [characterId]: errorMsg }));
              toast.error(errorMsg);
              cleanupJobSubscription(characterId, jobId);
            }
          }
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            logger.debug('Realtime connected for character image', {
              context: 'useCharacterIllustrations',
              metadata: { jobId, characterId },
            });
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            logger.warn('Realtime failed, starting polling', {
              context: 'useCharacterIllustrations',
              metadata: { jobId, characterId, status },
            });
            startPolling(jobId, characterId);
            const fallbackTimeout = fallbackTimeouts.current.get(characterId);
            if (fallbackTimeout) {
              clearTimeout(fallbackTimeout);
              fallbackTimeouts.current.delete(characterId);
            }
          }
        });

      realtimeChannels.current.set(jobId, channel);
      subscribingJobs.current.delete(jobId);

      // Fallback: Start polling if no Realtime events for 10 seconds
      const fallbackTimeout = setTimeout(() => {
        if (isMounted.current) {
          startPolling(jobId, characterId);
        }
      }, 10000);
      fallbackTimeouts.current.set(characterId, fallbackTimeout);
    },
    [saveIllustrationData, t, toast]
  );

  /**
   * Cleanup job subscription and remove job from status map
   */
  const cleanupJobSubscription = useCallback(
    (characterId: string, jobId: string) => {
      const channel = realtimeChannels.current.get(jobId);
      if (channel) {
        channel.unsubscribe();
        realtimeChannels.current.delete(jobId);
      }
      const interval = pollingIntervals.current.get(characterId);
      if (interval) {
        clearInterval(interval);
        pollingIntervals.current.delete(characterId);
      }
      const timeout = fallbackTimeouts.current.get(characterId);
      if (timeout) {
        clearTimeout(timeout);
        fallbackTimeouts.current.delete(characterId);
      }
      pollingRetryCounters.current.delete(characterId);

      // Remove job from status map to stop spinner
      setJobStatuses((prev) => {
        const next = new Map(prev);
        next.delete(characterId);
        return next;
      });
    },
    []
  );

  /**
   * Start polling as fallback
   */
  const startPolling = useCallback(
    (jobId: string, characterId: string) => {
      if (pollingIntervals.current.has(characterId)) return;

      logger.debug('Starting polling for character image', {
        context: 'useCharacterIllustrations',
        metadata: { characterId },
      });

      const maxRetries = 60; // 5 minutes at 5-second intervals (Pro model can take 3+ min)
      pollingRetryCounters.current.set(characterId, 0);

      const interval = setInterval(async () => {
        if (!isMounted.current) return;

        const retryCount = pollingRetryCounters.current.get(characterId) ?? 0;

        if (retryCount > maxRetries) {
          logger.error('Character image polling timed out', {
            context: 'useCharacterIllustrations',
            metadata: { jobId, characterId, retryCount },
          });

          if (!isMounted.current) return;
          setErrors((prev) => ({
            ...prev,
            [characterId]: 'Image generation timed out. Please try again.',
          }));
          cleanupJobSubscription(characterId, jobId);
          return;
        }

        pollingRetryCounters.current.set(characterId, retryCount + 1);

        try {
          const response = await apiFetch(`/api/exports/${jobId}`);
          if (!response.ok) return;
          if (!isMounted.current) return;

          const data = await response.json();

          if (data.success && data.job) {
            const job = data.job;

            if (job.status === 'COMPLETED') {
              const storagePath = job.imageStoragePath || job.metadata?.image?.storage_path;
              const prompt = job.imagePrompt || job.metadata?.image?.prompt;
              const optimizedPrompt = job.metadata?.image?.optimized_prompt;

              // Polling path mirrors the Realtime branch above — `mediaRef`
              // (typed in the API response) carries the bare GDrive fileId.
              const fileId = job.mediaRef?.fileId || '';
              if (storagePath && fileId) {
                // Calculate updated characters once (avoid stale closure)
                const imageData = {
                  storagePath,
                  imageUrl: fileId,
                  prompt: prompt || '',
                  generatedAt: job.completedAt,
                };

                // CRITICAL: Use illustrationRef.current for fresh data!
                // This avoids stale closure issues since the ref always has the latest value
                const currentCharacters = illustrationRef.current?.characters || [];
                const updatedCharacters = currentCharacters.map((char) => {
                  if (char.id !== characterId) return char;

                  // Target variantId (may be undefined → defaultRender). Metadata
                  // key is `variant_id` in new jobs, legacy `outfit_id` preserved for BC.
                  const metadataVariantId =
                    job?.metadata?.image?.variant_id
                    ?? job?.metadata?.image?.outfit_id
                    ?? undefined;
                  const targetVariantId = metadataVariantId ?? char.activeVariantId;

                  const updatedChar: IllustrationCharacter = { ...char };

                  if (targetVariantId) {
                    const existingRender = updatedChar.variantRenders?.[targetVariantId] ?? {};
                    updatedChar.variantRenders = {
                      ...(updatedChar.variantRenders || {}),
                      [targetVariantId]: {
                        ...existingRender,
                        image: imageData,
                        ...(optimizedPrompt && { optimizedPrompt }),
                      },
                    };
                  } else {
                    updatedChar.defaultRender = {
                      ...(updatedChar.defaultRender || {}),
                      image: imageData,
                      ...(optimizedPrompt && { optimizedPrompt }),
                    };
                  }

                  return updatedChar;
                });

                // Update local state
                setLocalCharacters(updatedCharacters);

                // Save to illustration data - only if we have characters to save
                if (updatedCharacters.length > 0) {
                  await saveIllustrationData({ characters: updatedCharacters });
                } else {
                  logger.warn('[useCharacterIllustrations] Skipping save - no characters found (polling)', {
                    context: 'useCharacterIllustrations.startPolling',
                    metadata: { characterId, hasIllustrationCharacters: !!illustrationRef.current?.characters?.length },
                  });
                }

                if (job.quotaInfo) {
                  toast.successWithQuota(
                    t('illustration.characterImageGenerated', 'Character image generated'),
                    job.quotaInfo
                  );
                } else if (job.creditsDeducted) {
                  toast.successWithQuota(
                    t('illustration.characterImageGenerated', 'Character image generated'),
                    { creditsUsed: job.creditsDeducted }
                  );
                } else {
                  toast.success(
                    t('illustration.characterImageGenerated', 'Character image generated')
                  );
                }
              }

              cleanupJobSubscription(characterId, jobId);
            } else if (job.status === 'ERROR') {
              const errorMsg =
                job.errorMessage ||
                t('illustration.errors.characterImageFailed', 'Image generation failed');
              setErrors((prev) => ({ ...prev, [characterId]: errorMsg }));
              toast.error(errorMsg);
              cleanupJobSubscription(characterId, jobId);
            }
          }
        } catch (err) {
          logger.error('Polling error', {
            context: 'useCharacterIllustrations',
            metadata: { error: String(err), characterId },
          });
        }
      }, 5000);

      pollingIntervals.current.set(characterId, interval);
    },
    [cleanupJobSubscription, saveIllustrationData, t, toast]
  );

  /**
   * Extract characters from story content
   */
  const extractCharacters = useCallback(
    async (params: {
      storyTitle: string;
      premise: string;
      sections: Array<{ title: string; content: string }>;
      mainCharacter?: { name: string; description?: string; traits?: string[]; species?: string; gender?: string; appearance?: string };
      supportingCharacters?: Array<{ name: string; role: string; species?: string; gender?: string; appearance?: string }>;
      existingCharacters?: Array<{
        id: string;
        name: string;
        description?: string;
        traits?: string[];
      }>;
      conversationContext?: string;
    }): Promise<IllustrationCharacter[]> => {
      setExtractionPhase('visual');

      try {
        logger.info('[useCharacterIllustrations] Extracting characters via two-phase pipeline', {
          context: 'useCharacterIllustrations.extractCharacters',
          metadata: {
            bookId,
            source,
            sectionCount: params.sections.length,
            hasExistingCharacters: !!params.existingCharacters?.length,
          },
        });

        // Two-phase pipeline: visual-extract → persona-pass-2.
        // Returns visual-child's `result_data` (slim IllustrationCharacter[]).
        const { extractedCharacters, creditsUsed: extractCreditsUsed } =
          await runCharacterExtractionPipeline({
            bookId,
            body: {
              bookId,
              storyTitle: params.storyTitle,
              premise: params.premise,
              sections: params.sections,
              mainCharacter: params.mainCharacter,
              supportingCharacters: params.supportingCharacters,
              existingCharacters: params.existingCharacters,
              conversationContext: params.conversationContext,
              mode: 'all-characters',
              source,
              bookLanguage,
            },
            onPhaseChange: (phase) => {
              if (phase === 'visual') setExtractionPhase('visual');
              else if (phase === 'persona') setExtractionPhase('persona');
            },
          });

        const extractQuotaInfo: QuotaInfo | undefined = extractCreditsUsed
          ? { creditsUsed: extractCreditsUsed, creditsRemaining: 0 }
          : undefined;

        // Translate each character's defaultRender.visualDescription to English
        // for TTI. The canonical name/details live on the entity (the
        // route upserted them); the translator endpoint is narrow (name + desc
        // + details), so we build the ad-hoc snapshot here. Canonical name is
        // not strictly required by the translator, so we pass the characterId
        // as a fallback label — the description is what matters.
        if (bookLanguage !== 'en') {
          for (const character of extractedCharacters) {
            const desc = character.defaultRender?.visualDescription;
            if (desc && !character.defaultRender?.visualDescriptionEnglish) {
              try {
                const { data: translateData } = await postViaJobPipeline<{ visualDescriptionEnglish?: string }>(
                  `${API_ENDPOINTS.ILLUSTRATION_TRANSLATE_PROTAGONIST}/initiate`,
                  {
                    character: {
                      id: character.id,
                      name: character.entityId ?? character.id,
                      visualDescription: desc,
                    },
                    sourceLanguage: bookLanguage,
                    bookId,
                  },
                  { context: 'useCharacterIllustrations.translateProtagonist' }
                );
                if (translateData?.visualDescriptionEnglish) {
                  character.defaultRender = {
                    ...(character.defaultRender || {}),
                    visualDescriptionEnglish: translateData.visualDescriptionEnglish,
                  };
                }
              } catch (translateError) {
                // Fallback: use original description (TTI will handle non-English)
                logger.warn('[useCharacterIllustrations] Translation failed, using original', {
                  context: 'useCharacterIllustrations.extractCharacters',
                  metadata: { characterId: character.id, error: String(translateError) },
                });
                character.defaultRender = {
                  ...(character.defaultRender || {}),
                  visualDescriptionEnglish: desc,
                };
              }
            }
          }
        } else {
          // For English books: copy visualDescription to visualDescriptionEnglish
          for (const character of extractedCharacters) {
            const desc = character.defaultRender?.visualDescription;
            if (desc && !character.defaultRender?.visualDescriptionEnglish) {
              character.defaultRender = {
                ...(character.defaultRender || {}),
                visualDescriptionEnglish: desc,
              };
            }
          }
        }

        // Update local state
        setLocalCharacters(extractedCharacters);

        // Save to illustration data
        await saveIllustrationData({ characters: extractedCharacters });

        // Show success toast
        if (extractQuotaInfo?.creditsUsed) {
          toast.successWithQuota(
            t('illustration.charactersExtracted', {
              count: extractedCharacters.length,
              defaultValue: `${extractedCharacters.length} characters extracted`,
            }),
            { creditsUsed: extractQuotaInfo.creditsUsed, creditsRemaining: 0 }
          );
        } else {
          toast.success(
            t('illustration.charactersExtracted', {
              count: extractedCharacters.length,
              defaultValue: `${extractedCharacters.length} characters extracted`,
            })
          );
        }

        logger.info('[useCharacterIllustrations] Characters extracted', {
          context: 'useCharacterIllustrations.extractCharacters',
          metadata: {
            characterCount: extractedCharacters.length,
            characterIds: extractedCharacters.map(
              (c: IllustrationCharacter) => c.id
            ),
          },
        });

        // Reload entity data so name/gender/species are available immediately
        // without requiring a page reload (entities were just upserted by the route).
        await refetchEntities();

        return extractedCharacters;
      } catch (error) {
        if (error instanceof InsufficientCreditsError) {
          notifyCredits(error);
          return [];
        }
        logger.error('[useCharacterIllustrations] Failed to extract characters', {
          context: 'useCharacterIllustrations.extractCharacters',
          metadata: { error: error instanceof Error ? error.message : 'Unknown' },
        });
        toast.error(
          t(
            'illustration.errors.extractCharactersFailed',
            'Could not analyze characters.'
          )
        );
        return [];
      } finally {
        setExtractionPhase('idle');
      }
    },
    [bookId, bookLanguage, source, saveIllustrationData, t, toast, refetchEntities, notifyCredits]
  );

  /**
   * Generate image for a specific character (active outfit)
   */
  const generateCharacterImage = useCallback(
    async (characterId: string, ttiModel?: string, referenceStoragePathOverride?: string, skipIdentityReference?: boolean) => {
      // Find character
      const character = localCharacters.find((c) => c.id === characterId);
      if (!character) {
        logger.error('[useCharacterIllustrations] Character not found', {
          context: 'useCharacterIllustrations.generateCharacterImage',
          metadata: { characterId },
        });
        return;
      }

      // Resolve the active render (variantRenders[activeVariantId] or defaultRender)
      const activeVariantId = character.activeVariantId;
      const activeRender: VariantRender = activeVariantId
        ? (character.variantRenders?.[activeVariantId] ?? {})
        : (character.defaultRender ?? {});
      // Entity-canonical name / details snapshot (they live on cnt_entities)
      const entityMatch = character.entityId ? entityById.get(character.entityId) : undefined;
      const characterName = (entityMatch as { name?: string } | undefined)?.name ?? '';
      const entityDetails: CharacterVisualDetails | undefined = entityMatch
        ? {
            appearance: (entityMatch as { appearance?: string }).appearance,
            clothing: (entityMatch as { clothing?: string }).clothing,
            distinctiveFeatures: (entityMatch as { distinctiveFeatures?: string }).distinctiveFeatures,
            age: (entityMatch as { age?: string }).age,
            bodyType: (entityMatch as { bodyType?: string }).bodyType,
            heightCategory: (entityMatch as { heightCategory?: CharacterVisualDetails['heightCategory'] }).heightCategory,
          }
        : undefined;
      // Variant definition (for variant-scoped details override), if active.
      const entityVariants = (entityMatch as { variants?: Array<{ id: string; details?: CharacterVisualDetails; visualDescriptionPrompt?: string; visualDescriptionPromptEnglish?: string }> } | undefined)?.variants;
      const activeVariantDef = activeVariantId
        ? entityVariants?.find((v) => v.id === activeVariantId)
        : undefined;

      // Deduplication
      const existingJob = jobStatuses.get(characterId);
      if (
        existingJob?.status === 'PENDING' ||
        existingJob?.status === 'PROCESSING'
      ) {
        logger.debug('[useCharacterIllustrations] Already generating', {
          context: 'useCharacterIllustrations.generateCharacterImage',
          metadata: { characterId },
        });
        return;
      }

      // Clear error
      setErrors((prev) => {
        const next = { ...prev };
        delete next[characterId];
        return next;
      });

      try {
        // Set immediate pending status to show loading spinner during LLM prompt generation
        setJobStatuses((prev) => new Map(prev).set(characterId, {
          id: `temp-${Date.now()}`,
          characterId,
          bookId,
          userId: '',
          status: 'PENDING',
          createdAt: new Date().toISOString(),
        }));

        logger.info('[useCharacterIllustrations] Initiating character image job', {
          context: 'useCharacterIllustrations.generateCharacterImage',
          metadata: { characterId, characterName, activeVariantId, hasRefOverride: !!referenceStoragePathOverride },
        });

        // Use English description for TTI if available. Fall back to variant-
        // def prompt (canonical) then the localized render text.
        const visualDescription =
          activeRender.visualDescriptionEnglish
          ?? activeVariantDef?.visualDescriptionPromptEnglish
          ?? activeRender.visualDescription
          ?? activeVariantDef?.visualDescriptionPrompt
          ?? '';

        // Step 1: Get optimized prompt via LLM (with quota tracking + credit toast)
        // Users can regenerate the cached prompt via the "Regenerate Prompt" button
        // in the TTI model selector (see regenerateVariantRenderPrompt).
        let optimizedPrompt = activeRender.optimizedPrompt;
        if (!optimizedPrompt) {
          const promptResult = await postViaJobPipeline<{ prompt?: string }>(
            '/api/ai/illustration/generate-character-prompt/initiate',
            {
              bookId,
              characterName,
              visualDescription,
              // Prefer variant-level details (if active) then entity-base details
              details: activeVariantDef?.details ?? entityDetails,
            },
            { context: 'useCharacterIllustrations.generateCharacterImage.prompt' }
          );

          if (!promptResult.data?.prompt) {
            throw new Error(t('illustration.promptOptimizationFailed', 'Prompt optimization failed'));
          }

          optimizedPrompt = promptResult.data.prompt;

          // Show credit toast
          if (promptResult.quotaInfo?.creditsUsed) {
            toast.successWithQuota(
              t('illustration.promptOptimized', 'Prompt optimized'),
              { creditsUsed: promptResult.quotaInfo.creditsUsed, creditsRemaining: 0 }
            );
          }
        }

        // Step 2: Resolve identity reference (for variant consistency)
        // Priorities: 1. Manual override, 2. Current render's image (if regenerating), 3. Default render's image
        let characterReferenceStoragePath = referenceStoragePathOverride;

        if (!skipIdentityReference && !characterReferenceStoragePath) {
          if (activeRender.image?.storagePath) {
            characterReferenceStoragePath = activeRender.image.storagePath;
          } else if (activeVariantId) {
            const defaultImage = character.defaultRender?.image?.storagePath;
            if (defaultImage) {
              characterReferenceStoragePath = defaultImage;
            }
          }
        }

        // Step 3: Initiate image generation
        const isWorldLevel = source === 'book-creator' && !!worldId;

        const response = await apiFetch('/api/exports/character-image/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookId,
            characterId,
            // variantId may be undefined (default render)
            ...(activeVariantId ? { variantId: activeVariantId } : {}),
            characterName,
            visualDescription,
            ...(styleReferenceIds?.length && { styleReferenceIds }),
            characterReferenceStoragePath, // For identity consistency
            ...(optimizedPrompt && { optimizedPrompt }),
            ...(isWorldLevel && { worldId, entityId: character.entityId ?? characterId }),
            ...(ttiModel && { ttiModel }),
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          if (response.status === 409 && data.jobId) {
            subscribeToJob(data.jobId, characterId);
            return;
          }
          throw new Error(data.error?.message || 'Image generation failed');
        }

        if (data.success && data.jobId) {
          const initialStatus: CharacterImageJob = {
            id: data.jobId,
            characterId,
            bookId,
            userId: '',
            status: 'PENDING',
            createdAt: new Date().toISOString(),
          };

          setJobStatuses((prev) => new Map(prev).set(characterId, initialStatus));
          subscribeToJob(data.jobId, characterId);
          return;
        }

        throw new Error('Invalid response from server');
      } catch (err) {
        // Clear pending status on failure (run for all error types)
        setJobStatuses((prev) => {
          const next = new Map(prev);
          next.delete(characterId);
          return next;
        });

        if (err instanceof InsufficientCreditsError) {
          notifyCredits(err);
          setErrors((prev) => ({ ...prev, [characterId]: 'Insufficient credits' }));
          return;
        }

        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        logger.error('[useCharacterIllustrations] Failed to generate image', {
          context: 'useCharacterIllustrations.generateCharacterImage',
          metadata: { characterId, error: errorMessage },
        });
        setErrors((prev) => ({ ...prev, [characterId]: errorMessage }));
      }
    },
    [bookId, localCharacters, styleReferenceIds, jobStatuses, subscribeToJob, source, worldId, t, toast, notifyCredits]
  );

  /**
   * Variant Management Methods
   *
   * Variants (previously "outfits") have a two-part lifecycle:
   *
   *   a) Definition lives on `cnt_book_entities.variants[]` — book-scope,
   *      canonical name + details + TTI prompt. Writes go through the
   *      `/api/books/[bookId]/characters/[entityId]/variants` route.
   *
   *   b) Rendering artefacts (generated image, cached optimized prompt)
   *      live on `book_data.illustration.characters[i].variantRenders[id]`
   *      — initialised empty at create time, populated by the TTI pipeline
   *      on first image generation.
   *
   *   c) The active-variant selection (`activeVariantId`) is UI-state and
   *      lives on the illustration overlay.
   */

  const createCharacterVariant = useCallback(
    async (
      characterId: string,
      name: string,
      details?: Partial<CharacterVisualDetails>,
      description?: string,
    ): Promise<string | null> => {
      const currentCharacters = illustrationRef.current?.characters || [];
      const targetChar = currentCharacters.find((c) => c.id === characterId);
      if (!targetChar?.entityId) {
        toast.error(t('illustration.variantCreateNoEntity', 'Character hat keine Entity — Variant nicht erstellbar.'));
        return null;
      }

      // 1. Persist the variant definition to cnt_book_entities.variants[]
      const newId = uuidv4();
      try {
        await apiClient.patch(
          `/api/books/${bookId}/characters/${targetChar.entityId}/variants`,
          {
            action: 'create',
            variant: {
              id: newId,
              name,
              ...(details && Object.keys(details).length > 0 ? { details } : {}),
              ...(description ? { visualDescriptionPrompt: description } : {}),
            },
          },
        );
      } catch (err) {
        logger.error('[createCharacterVariant] variant PATCH failed', {
          context: 'useCharacterIllustrations',
          error: err instanceof Error ? err.message : String(err),
          metadata: { characterId, entityId: targetChar.entityId },
        });
        toast.error(t('illustration.variantCreateFailed', 'Variant konnte nicht erstellt werden.'));
        return null;
      }

      // 2. Initialise an empty variantRenders[newId] slot in the illustration
      //    overlay and set it as active so the UI picks it up immediately.
      const updatedCharacters = currentCharacters.map((char) => {
        if (char.id !== characterId) return char;
        const existingRenders = char.variantRenders || {};
        return {
          ...char,
          activeVariantId: newId,
          variantRenders: {
            ...existingRenders,
            [newId]: { detailsReviewed: false },
          },
        };
      });

      setLocalCharacters(updatedCharacters);
      await saveIllustrationData({ characters: updatedCharacters });
      await refetchEntities();
      toast.success(t('illustration.variantCreated', 'Variant erstellt'));
      return newId;
    },
    [bookId, saveIllustrationData, t, toast, refetchEntities],
  );

  const deleteCharacterVariant = useCallback(
    async (characterId: string, variantId: string) => {
      const currentCharacters = illustrationRef.current?.characters || [];
      const targetChar = currentCharacters.find((c) => c.id === characterId);
      if (!targetChar?.entityId) return;

      try {
        await apiClient.patch(
          `/api/books/${bookId}/characters/${targetChar.entityId}/variants`,
          { action: 'delete', variantId },
        );
      } catch (err) {
        logger.error('[deleteCharacterVariant] failed', {
          context: 'useCharacterIllustrations',
          error: err instanceof Error ? err.message : String(err),
          metadata: { characterId, entityId: targetChar.entityId, variantId },
        });
        toast.error(t('illustration.variantDeleteFailed', 'Variant konnte nicht gelöscht werden.'));
        return;
      }

      const updatedCharacters = currentCharacters.map((char) => {
        if (char.id !== characterId) return char;
        const nextRenders = { ...(char.variantRenders || {}) };
        delete nextRenders[variantId];
        const nextActive = char.activeVariantId === variantId ? undefined : char.activeVariantId;
        return {
          ...char,
          variantRenders: Object.keys(nextRenders).length > 0 ? nextRenders : undefined,
          activeVariantId: nextActive,
        };
      });

      setLocalCharacters(updatedCharacters);
      await saveIllustrationData({ characters: updatedCharacters });
      await refetchEntities();
      toast.success(t('illustration.variantDeleted', 'Variant gelöscht'));
    },
    [bookId, saveIllustrationData, t, toast, refetchEntities],
  );

  const selectCharacterVariant = useCallback(
    async (characterId: string, variantId: string | null) => {
      const currentCharacters = illustrationRef.current?.characters || [];
      const updatedCharacters = currentCharacters.map((char) => {
        if (char.id !== characterId) return char;
        return { ...char, activeVariantId: variantId ?? undefined };
      });

      setLocalCharacters(updatedCharacters);
      await saveIllustrationData({ characters: updatedCharacters });
    },
    [saveIllustrationData],
  );

  const updateCharacterVariant = useCallback(
    async (
      characterId: string,
      variantId: string,
      patch: {
        name?: string;
        details?: Partial<CharacterVisualDetails>;
        visualDescriptionPrompt?: string;
        visualDescriptionPromptEnglish?: string;
      },
    ) => {
      const currentCharacters = illustrationRef.current?.characters || [];
      const targetChar = currentCharacters.find((c) => c.id === characterId);
      if (!targetChar?.entityId) return;

      try {
        await apiClient.patch(
          `/api/books/${bookId}/characters/${targetChar.entityId}/variants`,
          { action: 'update', variantId, patch },
        );
        await refetchEntities();
        // If prompt text changed, also clear the cached english + optimized
        // render prompts so they get regenerated on the next image run.
        if (patch.visualDescriptionPrompt !== undefined) {
          const updated = currentCharacters.map((char) => {
            if (char.id !== characterId) return char;
            const current = char.variantRenders?.[variantId];
            if (!current) return char;
            const nextRender = { ...current };
            delete nextRender.visualDescription;
            delete nextRender.visualDescriptionEnglish;
            delete nextRender.optimizedPrompt;
            return {
              ...char,
              variantRenders: { ...(char.variantRenders || {}), [variantId]: nextRender },
            };
          });
          setLocalCharacters(updated);
          await saveIllustrationData({ characters: updated });
        }
      } catch (err) {
        logger.error('[updateCharacterVariant] failed', {
          context: 'useCharacterIllustrations',
          error: err instanceof Error ? err.message : String(err),
          metadata: { characterId, entityId: targetChar.entityId, variantId },
        });
        toast.error(t('illustration.variantUpdateFailed', 'Variant konnte nicht aktualisiert werden.'));
      }
    },
    [bookId, saveIllustrationData, t, toast, refetchEntities],
  );

  /**
   * Update character details (structured metadata and/or visual description).
   * Merges partial details into existing details.
   */
  const updateCharacterDetails = useCallback(
    async (characterId: string, updates: {
      details?: Partial<CharacterVisualDetails>;
      visualDescription?: string;
      gender?: 'male' | 'female' | 'nonbinary' | 'unknown';
      species?: string;
    }) => {
      const currentCharacters = illustrationRef.current?.characters || [];
      const targetChar = currentCharacters.find((c) => c.id === characterId);

      // --- Canonical entity-base write --------------------------------------
      // If the character is linked to an entity, PATCH the base now so
      // every downstream reader (cast / SEO / thumbnail / section prompts) sees
      // the update. Legacy illustration-side writes below are kept as dual-
      // write until the legacy overlay fields are removed.
      if (targetChar?.entityId) {
        const basePatch: Record<string, unknown> = {};
        if (updates.gender !== undefined) basePatch.gender = updates.gender;
        if (updates.species !== undefined) basePatch.species = updates.species;
        if (updates.details) {
          if (updates.details.appearance !== undefined) basePatch.appearance = updates.details.appearance;
          if (updates.details.clothing !== undefined) basePatch.clothing = updates.details.clothing;
          if (updates.details.distinctiveFeatures !== undefined) basePatch.distinctiveFeatures = updates.details.distinctiveFeatures;
          if (updates.details.age !== undefined) basePatch.age = updates.details.age;
          if (updates.details.bodyType !== undefined) basePatch.bodyType = updates.details.bodyType;
          if (updates.details.heightCategory !== undefined) basePatch.heightCategory = updates.details.heightCategory;
          // `personality` maps to entity.data.traits[0] for now (single-slot).
          // The LLM extraction schema only emits one personality string, so a
          // 1-element array is the expected shape on the canonical side.
          if (updates.details.personality !== undefined) {
            basePatch.traits = updates.details.personality ? [updates.details.personality] : [];
          }
        }
        if (Object.keys(basePatch).length > 0) {
          try {
            await apiClient.patch(
              `/api/books/${bookId}/characters/${targetChar.entityId}/base`,
              basePatch,
            );
            // Re-pull the entity-canonical view so the join in the render
            // picks up the new gender / species / traits immediately.
            await refetchEntities();
          } catch (err) {
            // Non-fatal: the illustration-side write below still succeeds, the
            // entity will catch up on the next edit. We surface via toast so
            // the drift is visible.
            logger.error('[updateCharacterDetails] entity-base patch failed', {
              context: 'useCharacterIllustrations',
              error: err instanceof Error ? err.message : String(err),
              metadata: { characterId, entityId: targetChar.entityId, keys: Object.keys(basePatch) },
            });
            toast.error(t('illustration.entitySyncError', 'Konnte Character-Entity nicht aktualisieren — Illustration wurde gespeichert.'));
          }
        }
      }

      // --- Illustration-side write limited to the active render -----------
      // Canonical details live on the entity (written above). The overlay only
      // stores per-render visualDescription — update it so the next TTI call
      // picks up the localised text the user just edited.
      if (updates.visualDescription !== undefined) {
        const updatedCharacters = currentCharacters.map((char) => {
          if (char.id !== characterId) return char;
          const activeVariantId = char.activeVariantId;
          if (activeVariantId) {
            const existing = char.variantRenders?.[activeVariantId] ?? {};
            return {
              ...char,
              variantRenders: {
                ...(char.variantRenders || {}),
                [activeVariantId]: {
                  ...existing,
                  visualDescription: updates.visualDescription,
                  // invalidate cached english/optimized so TTI re-translates
                  visualDescriptionEnglish: undefined,
                  optimizedPrompt: undefined,
                },
              },
            };
          }
          return {
            ...char,
            defaultRender: {
              ...(char.defaultRender || {}),
              visualDescription: updates.visualDescription,
              visualDescriptionEnglish: undefined,
              optimizedPrompt: undefined,
            },
          };
        });
        setLocalCharacters(updatedCharacters);
        await saveIllustrationData({ characters: updatedCharacters });
      }
    },
    [saveIllustrationData, bookId, toast, t, refetchEntities]
  );

  /**
   * Update book-scoped overrides for a character. Writes directly to
   * `cnt_book_entities.overrides` via `PATCH /api/books/:bookId/characters/
   * :entityId/book-override`. No illustration-side write, no dual-write —
   * book-overrides only exist on the pivot row.
   *
   * Empty / null values in the patch remove the override for that key so
   * the entity base shines through again.
   */
  const updateCharacterBookOverride = useCallback(
    async (characterId: string, patch: Record<string, unknown>) => {
      const currentCharacters = illustrationRef.current?.characters || [];
      const targetChar = currentCharacters.find((c) => c.id === characterId);
      if (!targetChar?.entityId) {
        logger.warn('[updateCharacterBookOverride] character has no entityId', {
          context: 'useCharacterIllustrations',
          metadata: { characterId },
        });
        toast.error(t('illustration.bookOverrideNoEntity', 'Dieser Character ist nicht mit einer Entity verknüpft — Book-Override ist nicht möglich.'));
        return;
      }

      try {
        await apiClient.patch(
          `/api/books/${bookId}/characters/${targetChar.entityId}/book-override`,
          patch,
        );
        await refetchEntities();
        // If the user edited the prompt seed, clear L4 (render.visualDescription)
        // so the new L2 value is immediately visible — L4 rebuilds on next TTI-gen.
        if ('visualDescriptionPrompt' in patch) {
          const updated = currentCharacters.map((char) => {
            if (char.id !== characterId) return char;
            const current = char.defaultRender;
            if (!current) return char;
            const nextRender = { ...current };
            delete nextRender.visualDescription;
            delete nextRender.visualDescriptionEnglish;
            delete nextRender.optimizedPrompt;
            return { ...char, defaultRender: nextRender };
          });
          setLocalCharacters(updated);
          await saveIllustrationData({ characters: updated });
        }
        logger.debug('[updateCharacterBookOverride] saved', {
          context: 'useCharacterIllustrations',
          metadata: { characterId, entityId: targetChar.entityId, keys: Object.keys(patch) },
        });
      } catch (err) {
        logger.error('[updateCharacterBookOverride] failed', {
          context: 'useCharacterIllustrations',
          error: err instanceof Error ? err.message : String(err),
          metadata: { characterId, entityId: targetChar.entityId },
        });
        toast.error(t('illustration.bookOverrideError', 'Book-Override konnte nicht gespeichert werden.'));
        throw err;
      }
    },
    [bookId, toast, t, refetchEntities, saveIllustrationData]
  );

  /**
   * Update the voice phrase for a character's entity-level voice config
   * (`cnt_entities.voice_config.voicePhrase[locale]`). Does a safe
   * read-modify-write: reads the current voiceConfig from the entity join,
   * merges the new phrase, and PUTs the full config so `voiceName` and
   * other fields are preserved.
   */
  const updateCharacterVoicePhrase = useCallback(
    async (characterId: string, locale: string, phrase: string) => {
      const currentCharacters = illustrationRef.current?.characters || [];
      const targetChar = currentCharacters.find((c) => c.id === characterId);
      if (!targetChar?.entityId) {
        logger.warn('[updateCharacterVoicePhrase] character has no entityId', {
          context: 'useCharacterIllustrations',
          metadata: { characterId },
        });
        return;
      }
      const entityMatch = entityById.get(targetChar.entityId);
      const currentVoiceConfig = (entityMatch as { voiceConfig?: CharacterDetail['voiceConfig'] } | undefined)?.voiceConfig;
      const merged = {
        ...(currentVoiceConfig || {}),
        voicePhrase: {
          ...(currentVoiceConfig?.voicePhrase || {}),
          [locale]: phrase.trim(),
        },
        updatedAt: new Date().toISOString(),
      };
      try {
        await apiClient.put(`/api/voice-config/entity/${targetChar.entityId}`, merged);
        await refetchEntities();
      } catch (err) {
        logger.error('[updateCharacterVoicePhrase] failed', {
          context: 'useCharacterIllustrations',
          error: err instanceof Error ? err.message : String(err),
          metadata: { characterId, entityId: targetChar.entityId, locale },
        });
        toast.error(t('illustration.voicePhraseUpdateError', 'Voice-Phrase konnte nicht gespeichert werden.'));
        throw err;
      }
    },
    [entityById, toast, t, refetchEntities]
  );

  /**
   * Mark a variant's render details as reviewed so the review-before-generate
   * intercept is cleared. `variantId` undefined targets the default render
   * (which is implicitly reviewed — call is a no-op in that case).
   *
   * Renamed from `markOutfitDetailsReviewed`.
   */
  const markVariantDetailsReviewed = useCallback(
    async (characterId: string, variantId: string | undefined) => {
      if (!variantId) return; // default render has no review flow
      const currentCharacters = illustrationRef.current?.characters || [];
      const updatedCharacters = currentCharacters.map((char) => {
        if (char.id !== characterId) return char;
        const current = char.variantRenders?.[variantId];
        if (!current) return char;
        return {
          ...char,
          variantRenders: {
            ...(char.variantRenders || {}),
            [variantId]: { ...current, detailsReviewed: true },
          },
        };
      });
      setLocalCharacters(updatedCharacters);
      await saveIllustrationData({ characters: updatedCharacters });
    },
    [saveIllustrationData]
  );

  /**
   * Regenerate the optimized TTI prompt for the active render (no TTI call).
   * Used by the "Regenerate Prompt" / "Preview Prompt" buttons in the preview panel.
   *
   * Reads variant data from `cnt_book_entities.variants[]` via the
   * zipped entity-match and writes the result to the matching entry in
   * `variantRenders[variantId]` (or to `defaultRender` when no variant is
   * active).
   */
  const regenerateVariantRenderPrompt = useCallback(
    async (characterId: string, variantId: string | undefined): Promise<{ success: boolean; prompt?: string }> => {
      const currentCharacters = illustrationRef.current?.characters || [];
      const character = currentCharacters.find((c) => c.id === characterId);
      if (!character) {
        toast.error(t('illustration.errors.characterNotFound', 'Character not found'));
        return { success: false };
      }

      // Resolve the variant definition from the entity join (canonical
      // source; the illustration overlay never stores these fields any more).
      const entityMatch = character.entityId ? entityById.get(character.entityId) : undefined;
      const variants = (entityMatch as { variants?: Array<{ id: string; visualDescriptionPrompt?: string; visualDescriptionPromptEnglish?: string; details?: CharacterVisualDetails }> } | undefined)?.variants;
      const variantDef = variantId ? variants?.find((v) => v.id === variantId) : undefined;

      const activeRender: VariantRender | undefined = variantId
        ? character.variantRenders?.[variantId]
        : character.defaultRender;

      const visualDescription =
        activeRender?.visualDescriptionEnglish
        ?? activeRender?.visualDescription
        ?? variantDef?.visualDescriptionPromptEnglish
        ?? variantDef?.visualDescriptionPrompt
        ?? (entityMatch as { visualDescriptionPromptEnglish?: string } | undefined)?.visualDescriptionPromptEnglish
        ?? (entityMatch as { visualDescriptionPrompt?: string } | undefined)?.visualDescriptionPrompt
        ?? '';

      const mergedDetails =
        variantDef?.details
        ?? {
          appearance: (entityMatch as { appearance?: string } | undefined)?.appearance,
          clothing: (entityMatch as { clothing?: string } | undefined)?.clothing,
          distinctiveFeatures: (entityMatch as { distinctiveFeatures?: string } | undefined)?.distinctiveFeatures,
          age: (entityMatch as { age?: string } | undefined)?.age,
          bodyType: (entityMatch as { bodyType?: string } | undefined)?.bodyType,
          heightCategory: (entityMatch as { heightCategory?: string } | undefined)?.heightCategory,
        };

      let newPrompt: string;
      let regenQuotaInfo: { creditsUsed?: number; costDollars?: number } | undefined;
      try {
        const result = await postViaJobPipeline<{ prompt?: string }>(
          '/api/ai/illustration/generate-character-prompt/initiate',
          {
            bookId,
            characterName: entityMatch?.name ?? '',
            visualDescription,
            details: mergedDetails,
          },
          { context: 'useCharacterIllustrations.regenerateVariantRenderPrompt' }
        );
        if (!result.data?.prompt) {
          throw new Error(t('illustration.promptOptimizationFailed', 'Prompt optimization failed'));
        }
        newPrompt = result.data.prompt;
        regenQuotaInfo = result.quotaInfo;

        // Persist to the right slot — variantRenders[variantId] or defaultRender.
        const updatedCharacters = currentCharacters.map((c) => {
          if (c.id !== characterId) return c;
          if (variantId) {
            const currentRender = c.variantRenders?.[variantId] ?? {};
            return {
              ...c,
              variantRenders: {
                ...(c.variantRenders || {}),
                [variantId]: { ...currentRender, optimizedPrompt: newPrompt },
              },
            };
          }
          return {
            ...c,
            defaultRender: { ...(c.defaultRender || {}), optimizedPrompt: newPrompt },
          };
        });
        setLocalCharacters(updatedCharacters);
        await saveIllustrationData({ characters: updatedCharacters });

        if (regenQuotaInfo?.creditsUsed) {
          toast.successWithQuota(
            t('illustration.promptOptimized', 'Prompt optimized'),
            { creditsUsed: regenQuotaInfo.creditsUsed, creditsRemaining: 0 }
          );
        }

        return { success: true, prompt: newPrompt };
      } catch (error) {
        if (error instanceof InsufficientCreditsError) {
          notifyCredits(error);
          return { success: false };
        }
        const msg = error instanceof Error ? error.message : 'Prompt regeneration failed';
        toast.error(msg);
        return { success: false };
      }
    },
    [bookId, saveIllustrationData, t, toast, entityById, notifyCredits]
  );

  /**
   * Regenerate character image
   */
  const regenerateCharacterImage = useCallback(
    async (characterId: string, ttiModel?: string, skipIdentityReference?: boolean) => {
      await generateCharacterImage(characterId, ttiModel, undefined, skipIdentityReference);
    },
    [generateCharacterImage]
  );

  /**
   * Clear error for a character
   */
  const clearError = useCallback((characterId: string) => {
    setErrors((prev) => {
      const next = { ...prev };
      delete next[characterId];
      return next;
    });
  }, []);

  /**
   * Delete character image
   */
  const deleteCharacterImage = useCallback(
    async (characterId: string): Promise<DeleteImageResult> => {
      try {
        const response = await apiFetch('/api/images/delete-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'character',
            bookId,
            characterId,
          }),
        });

        const data = await response.json();

        if (response.status === 409 && data.error?.code === 'HAS_VARIANTS') {
          toast.error(
            t('illustration.deleteBlockedByVariants',
              'This image has {{count}} variants. Promote a variant to base first.',
              { count: data.error.variantCount })
          );
          return { success: false, hasVariants: true, variantCount: data.error.variantCount };
        }

        if (!response.ok) {
          throw new Error(data.error?.message || 'Delete failed');
        }

        // Update local state — clear image from active render slot
        const currentCharacters = illustrationRef.current?.characters || [];
        const updatedCharacters = currentCharacters.map((char) => {
          if (char.id !== characterId) return char;
          const activeVariantId = char.activeVariantId;
          if (activeVariantId) {
            const existing = char.variantRenders?.[activeVariantId];
            if (!existing) return char;
            const { image: _image, ...restRender } = existing;
            return {
              ...char,
              variantRenders: {
                ...(char.variantRenders || {}),
                [activeVariantId]: restRender,
              },
            };
          }
          if (!char.defaultRender) return char;
          const { image: _image, ...restDefault } = char.defaultRender;
          return { ...char, defaultRender: restDefault };
        });
        setLocalCharacters(updatedCharacters);

        // Save to illustration data
        if (updatedCharacters.length > 0) {
          await saveIllustrationData({ characters: updatedCharacters });
        }

        toast.success(t('illustration.imageDeleted', 'Image deleted'));

        logger.info('[useCharacterIllustrations] Character image deleted', {
          context: 'useCharacterIllustrations.deleteCharacterImage',
          metadata: { characterId },
        });

        return { success: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Delete failed';
        logger.error('[useCharacterIllustrations] Failed to delete character image', {
          context: 'useCharacterIllustrations.deleteCharacterImage',
          metadata: { characterId, error: message },
        });
        toast.error(message);
        return { success: false };
      }
    },
    [bookId, saveIllustrationData, t, toast]
  );

  /**
   * Swap character image (select from history)
   */
  const swapCharacterImage = useCallback(
    async (characterId: string, imageData: CharacterImageSwapData, targetVariantId?: string) => {
      // Use illustrationRef for consistent access pattern
      const currentCharacters = illustrationRef.current?.characters || [];
      const character = currentCharacters.find((c) => c.id === characterId);
      if (!character) {
        logger.error('[useCharacterIllustrations] Character not found for swap', {
          context: 'useCharacterIllustrations.swapCharacterImage',
          metadata: { characterId },
        });
        throw new Error('Character not found');
      }

      logger.info('[useCharacterIllustrations] Swapping character image', {
        context: 'useCharacterIllustrations.swapCharacterImage',
        metadata: { characterId, targetVariantId },
      });

      // Calculate updated characters from current illustration state
      const updatedCharacters = currentCharacters.map((char) => {
        if (char.id !== characterId) return char;

        const newImageData = {
          storagePath: imageData.storagePath,
          imageUrl: imageData.imageUrl,
          prompt: imageData.prompt,
          generatedAt: imageData.generatedAt,
        };

        // Target variantId (explicit arg wins; otherwise active variant; otherwise default render)
        const variantToUpdate = targetVariantId ?? char.activeVariantId;
        const updatedChar: IllustrationCharacter = { ...char };

        if (variantToUpdate) {
          const existing = char.variantRenders?.[variantToUpdate] ?? {};
          updatedChar.variantRenders = {
            ...(char.variantRenders || {}),
            [variantToUpdate]: { ...existing, image: newImageData },
          };
        } else {
          updatedChar.defaultRender = {
            ...(char.defaultRender || {}),
            image: newImageData,
          };
        }

        return updatedChar;
      });

      // Update local state
      setLocalCharacters(updatedCharacters);

      // Save to illustration data - with defensive check
      if (updatedCharacters.length > 0) {
        await saveIllustrationData({ characters: updatedCharacters });
      } else {
        logger.warn('[useCharacterIllustrations] Skipping save - no characters found (swap)', {
          context: 'useCharacterIllustrations.swapCharacterImage',
          metadata: { characterId },
        });
      }

      logger.info('[useCharacterIllustrations] Character image swapped', {
        context: 'useCharacterIllustrations.swapCharacterImage',
        metadata: { characterId },
      });
    },
    [saveIllustrationData]
  );

  /**
   * Create an image variant of an existing character image.
   *
   * Renamed from `createCharacterVariant` to disambiguate from the
   * appearance-variant (outfit) flow. Unchanged behaviour.
   */
  const createCharacterImageVariant = useCallback(
    async (characterId: string, data: CreateCharacterVariantData) => {
      // Deduplication
      const existingJob = jobStatuses.get(characterId);
      if (
        existingJob?.status === 'PENDING' ||
        existingJob?.status === 'PROCESSING'
      ) {
        logger.debug('[useCharacterIllustrations] Already generating variant', {
          context: 'useCharacterIllustrations.createCharacterImageVariant',
          metadata: { characterId },
        });
        return;
      }

      // Clear error
      setErrors((prev) => {
        const next = { ...prev };
        delete next[characterId];
        return next;
      });

      try {
        logger.info('[useCharacterIllustrations] Creating character image variant', {
          context: 'useCharacterIllustrations.createCharacterVariant',
          metadata: { characterId, variationPrompt: data.variationPrompt.substring(0, 100) },
        });

        const response = await apiFetch('/api/exports/character-image-variant/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookId,
            characterId,
            variationPrompt: data.variationPrompt,
            sourceImageStoragePath: data.sourceImageStoragePath,
            ...(data.variantId && { variantId: data.variantId }),
            ...(data.ttiModel && { ttiModel: data.ttiModel }),
          }),
        });

        const responseData = await response.json();

        if (!response.ok) {
          if (response.status === 409 && responseData.jobId) {
            subscribeToJob(responseData.jobId, characterId);
            return;
          }
          const errorMsg =
            typeof responseData.error === 'string'
              ? responseData.error
              : responseData.error?.message || 'Variant generation failed';
          throw new Error(errorMsg);
        }

        if (responseData.success && responseData.jobId) {
          const initialStatus: CharacterImageJob = {
            id: responseData.jobId,
            characterId,
            bookId,
            userId: '',
            status: 'PENDING',
            createdAt: new Date().toISOString(),
          };

          setJobStatuses((prev) => new Map(prev).set(characterId, initialStatus));
          subscribeToJob(responseData.jobId, characterId);

          logger.info('[useCharacterIllustrations] Character variant job created', {
            context: 'useCharacterIllustrations.createCharacterVariant',
            metadata: { jobId: responseData.jobId, characterId },
          });
          return;
        }

        throw new Error('Invalid response from server');
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Unknown error';
        logger.error('[useCharacterIllustrations] Failed to create variant', {
          context: 'useCharacterIllustrations.createCharacterVariant',
          metadata: { characterId, error: errorMessage },
        });
        setErrors((prev) => ({ ...prev, [characterId]: errorMessage }));
      }
    },
    [bookId, jobStatuses, subscribeToJob]
  );

  /**
   * Check if a specific character image is currently generating
   */
  const isCharacterGenerating = useCallback(
    (characterId: string): boolean => {
      const job = jobStatuses.get(characterId);
      return job?.status === 'PENDING' || job?.status === 'PROCESSING';
    },
    [jobStatuses]
  );

  // Build characters with status
  // FLATTENING: we merge the canonical entity view (base + book-override
  // from `useBookCharacters`, variant.details layered on top when a variant
  // is active) with the rendering artefact of the active variant
  // (`variantRenders[activeVariantId]`) or the default render
  // (`defaultRender`). UI consumers keep reading the legacy flat fields
  // without caring about the split.
  const characters: CharacterWithStatus[] = localCharacters.map((char) => {
    const job = jobStatuses.get(char.id);
    const entityMatch = char.entityId ? entityById.get(char.entityId) : undefined;

    const activeVariantId = char.activeVariantId;
    const activeRender: VariantRender | undefined = activeVariantId
      ? char.variantRenders?.[activeVariantId]
      : char.defaultRender;

    // When a variant is active, the loader should already have merged the
    // variant details on top of base+override (via `activeVariantByEntity`).
    // We still re-apply variant.details here as a defensive fallback so the
    // UI shows the right thing even if a caller forgot to pass the map.
    const entityVariants = (entityMatch as { variants?: Array<{ id: string; details?: Record<string, unknown>; visualDescriptionPrompt?: string; visualDescriptionPromptEnglish?: string }> } | undefined)?.variants;
    const activeVariantDef = activeVariantId
      ? entityVariants?.find((v) => v.id === activeVariantId)
      : undefined;
    const variantDetails = activeVariantDef?.details as CharacterVisualDetails | undefined;

    const traitsArr = (entityMatch as { traits?: string[] } | undefined)?.traits;
    const personalityFromTraits = traitsArr && traitsArr.length > 0 ? traitsArr.join(', ') : undefined;

    const mergedDetails: CharacterVisualDetails = {
      appearance: variantDetails?.appearance ?? entityMatch?.appearance,
      clothing: variantDetails?.clothing ?? entityMatch?.clothing,
      distinctiveFeatures: variantDetails?.distinctiveFeatures ?? entityMatch?.distinctiveFeatures,
      age: variantDetails?.age ?? entityMatch?.age,
      personality: variantDetails?.personality ?? personalityFromTraits,
      bodyType: variantDetails?.bodyType ?? entityMatch?.bodyType,
      heightCategory: variantDetails?.heightCategory
        ?? (entityMatch?.heightCategory as CharacterVisualDetails['heightCategory']),
    };

    const variants = (entityMatch as { variants?: CharacterWithStatus['variants'] } | undefined)?.variants;

    // Compute provenance client-side because the server-side loader
    // doesn't know which variant is currently active (that's book-overlay
    // state, not entity state). Variant-override wins when:
    //   - a variant is active, AND
    //   - the variant's details has a non-empty value for this key
    // else we fall back to the entity-merged provenance coming from the
    // loader (`entity` / `book-override`).
    const serverSource = (entityMatch as { _source?: Record<string, 'entity' | 'book-override' | 'variant-override'> } | undefined)?._source;
    let computedSource: Record<string, 'entity' | 'book-override' | 'variant-override'> | undefined;
    if (activeVariantId && variantDetails) {
      const variantScopedKeys = [
        'age',
        'appearance',
        'clothing',
        'distinctiveFeatures',
        'bodyType',
        'heightCategory',
      ] as const;
      const hasVariantValue = (key: string): boolean => {
        const v = (variantDetails as Record<string, unknown>)[key];
        if (v === null || v === undefined) return false;
        if (typeof v === 'string') return v.trim().length > 0;
        if (Array.isArray(v)) return v.length > 0;
        return true;
      };
      computedSource = { ...(serverSource || {}) };
      for (const key of variantScopedKeys) {
        if (hasVariantValue(key)) {
          computedSource[key] = 'variant-override';
        }
      }
      // visualDescriptionPrompt follows the same 4-layer model.
      if (activeVariantDef?.visualDescriptionPrompt && activeVariantDef.visualDescriptionPrompt.trim().length > 0) {
        computedSource.visualDescriptionPrompt = 'variant-override';
      }
    } else {
      computedSource = serverSource;
    }

    return {
      ...char,
      // Flatten active render into the legacy top-level fields
      // visualDescription falls through 4 layers in priority order:
      //   L4 render.visualDescription  (latest LLM-generated, cached on image)
      //   L3 variant.visualDescriptionPrompt  (user-edited variant seed)
      //   L2/L1 entity.visualDescriptionPrompt  (merged base + book-override seed)
      // When the user edits this field in the modal, writes go to L2 or L3
      // (not L4) — L4 gets overwritten on the next TTI-gen anyway.
      visualDescription:
        activeRender?.visualDescription
        ?? activeVariantDef?.visualDescriptionPrompt
        ?? (entityMatch as { visualDescriptionPrompt?: string } | undefined)?.visualDescriptionPrompt
        ?? undefined,
      visualDescriptionEnglish:
        activeRender?.visualDescriptionEnglish
        ?? activeVariantDef?.visualDescriptionPromptEnglish
        ?? (entityMatch as { visualDescriptionPromptEnglish?: string } | undefined)?.visualDescriptionPromptEnglish
        ?? undefined,
      optimizedPrompt: activeRender?.optimizedPrompt,
      image: activeRender?.image,
      details: mergedDetails,
      // Canonical identity fields from entity base + override merge
      name: entityMatch?.name ?? '',
      gender: entityMatch?.gender,
      species: entityMatch?.species,
      // Schema split: surface persona-domain fields for the modal's
      // "Persönlichkeit" (personality) tab. These come from data.persona.{traits,
      // speakingStyle} via loadBookCharacterDetails (CharacterDetail).
      traits: traitsArr,
      speakingStyle: (entityMatch as { speakingStyle?: string } | undefined)?.speakingStyle,
      description: (entityMatch as { description?: string } | undefined)?.description,
      voiceConfig: (entityMatch as { voiceConfig?: CharacterDetail['voiceConfig'] } | undefined)?.voiceConfig,
      entityWorldId: (entityMatch as { worldId?: string } | undefined)?.worldId,
      _source: computedSource,
      variants,
      // Runtime status
      isGenerating: job?.status === 'PENDING' || job?.status === 'PROCESSING',
      error: errors[char.id],
    };
  });

  const isAnyGenerating = Array.from(jobStatuses.values()).some(
    (job) => job.status === 'PENDING' || job.status === 'PROCESSING'
  );

  return {
    characters,
    isExtracting,
    isExtractingVisual,
    isRefiningPersona,
    isAnyGenerating,
    extractCharacters,
    generateCharacterImage,
    regenerateCharacterImage,
    regenerateVariantRenderPrompt,
    createCharacterImageVariant,
    isCharacterGenerating,
    swapCharacterImage,
    deleteCharacterImage,
    clearError,
    createCharacterVariant,
    deleteCharacterVariant,
    selectCharacterVariant,
    updateCharacterVariant,
    updateCharacterDetails,
    updateCharacterBookOverride,
    updateCharacterVoicePhrase,
    refetchCharacters: refetchEntities,
    markVariantDetailsReviewed,
    estimatedCredits: getEstimatedTTICredits(1),
    primaryCharacter: characters[0] || null,
    hasCharacters: characters.length > 0,
  };
}
