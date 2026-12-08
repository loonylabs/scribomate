/**
 * CharacterIllustrationList - Grid container for multi-character illustration
 *
 * Displays characters in a responsive grid layout matching the section moments design.
 * Used in Whiteboard and Book Creator workflows.
 *
 * @since Multi-Character Feature v1.0
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Users,
  CheckCircle2,
  Clock,
  Wand2,
  Loader2,
  User,
  Palette,
  Shirt,
  Sparkles,
  Heart,
  PersonStanding,
  Ruler,
} from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { ImageGridCard } from './ImageGridCard';
import { CreateVariantModal, type CreateVariantData } from './CreateVariantModal';
import { CharacterVariantModal as CharacterOutfitModal } from './CharacterVariantModal';
import { CharacterIdentityPickerModal } from './CharacterIdentityPickerModal';
import { TTIModelSelectorModal } from './TTIModelSelectorModal';
import { useTTIModelSelection } from '@/lib/hooks/illustration/useTTIModelSelection';
import { CharacterMetadataModal } from './CharacterMetadataModal';
import type { CharacterWithStatus, CharacterImageSwapData } from '@/lib/hooks/illustration/useCharacterIllustrations';

// Format credits with thousands separator
const formatCredits = (credits: number) => {
  return credits.toLocaleString('en-US');
};

/** Structured tooltip for character info button — matches MomentInfoButton pattern */
function CharacterTooltipContent({
  character,
}: {
  character: CharacterWithStatus;
}) {
  const details = character.details;
  return (
    <>
      {details?.age && (
        <div className="flex items-center gap-1 text-text-secondary">
          <User className="w-2.5 h-2.5 flex-shrink-0 text-text-muted" />
          <span className="truncate">{details.age}</span>
        </div>
      )}
      {details?.appearance && (
        <div className="flex items-center gap-1 text-text-secondary">
          <Palette className="w-2.5 h-2.5 flex-shrink-0 text-text-muted" />
          <span className="truncate">{details.appearance}</span>
        </div>
      )}
      {details?.clothing && (
        <div className="flex items-center gap-1 text-text-secondary">
          <Shirt className="w-2.5 h-2.5 flex-shrink-0 text-text-muted" />
          <span className="truncate">{details.clothing}</span>
        </div>
      )}
      {details?.distinctiveFeatures && (
        <div className="flex items-center gap-1 text-text-secondary">
          <Sparkles className="w-2.5 h-2.5 flex-shrink-0 text-text-muted" />
          <span className="truncate">{details.distinctiveFeatures}</span>
        </div>
      )}
      {details?.personality && (
        <div className="flex items-center gap-1 text-text-secondary">
          <Heart className="w-2.5 h-2.5 flex-shrink-0 text-text-muted" />
          <span className="truncate">{details.personality}</span>
        </div>
      )}
      {details?.bodyType && (
        <div className="flex items-center gap-1 text-text-secondary">
          <PersonStanding className="w-2.5 h-2.5 flex-shrink-0 text-text-muted" />
          <span className="truncate">{details.bodyType}</span>
        </div>
      )}
      {details?.heightCategory && (
        <div className="flex items-center gap-1 text-text-secondary">
          <Ruler className="w-2.5 h-2.5 flex-shrink-0 text-text-muted" />
          <span className="truncate">{details.heightCategory}</span>
        </div>
      )}
      {!details && character.visualDescription && (
        <p className="text-text-muted line-clamp-3">{character.visualDescription}</p>
      )}
    </>
  );
}

interface CharacterIllustrationListProps {
  /** Book ID for image history */
  bookId: string;
  /** Characters with runtime status */
  characters: CharacterWithStatus[];
  /** Generate callback for a character (with optional model selection and identity reference) */
  onGenerate: (characterId: string, ttiModel?: string, referenceStoragePath?: string) => void;
  /** Regenerate callback for a character (with optional model selection and identity reference) */
  onRegenerate: (characterId: string, ttiModel?: string, skipIdentityReference?: boolean) => void;
  /** Swap image callback for a character */
  onSwap?: (characterId: string, imageData: CharacterImageSwapData, outfitId?: string) => void;
  /** Create variant callback for a character */
  onCreateVariant?: (characterId: string, data: CreateVariantData) => void;
  /** Check if a character image is generating (for variant modal) */
  isCharacterGenerating?: (characterId: string) => boolean;
  /** Promote variant to base callback */
  onPromoteToBase?: (jobId: string) => void;
  /** Swap variant with base callback */
  onSwapWithBase?: (variantJobId: string, baseJobId: string) => void;
  /** Delete variant callback */
  onDeleteVariant?: (jobId: string) => Promise<{ success: boolean }>;
  /** Delete image callback for a character */
  onDelete?: (characterId: string) => void;
  /** Upload image callback for a character */
  onUpload?: (characterId: string) => void;
  /** Whether an upload is in progress */
  isUploading?: boolean;
  /** The characterId currently being uploaded */
  uploadingCharacterId?: string | null;
  /** Extract characters callback */
  onExtractCharacters?: () => void;
  /** Is extraction in progress (true while either visual or persona phase is running). */
  isExtracting?: boolean;
  /** Phase 1 — visual extraction is running. */
  isExtractingVisual?: boolean;
  /** Phase 2 — persona refine is running. */
  isRefiningPersona?: boolean;
  /** Variant management (variants were formerly called outfits) */
  onCreateOutfit?: (characterId: string, name: string, details?: Partial<import('@/shared/types/tti.character.types').CharacterVisualDetails>, description?: string) => Promise<string | null>;
  onDeleteOutfit?: (characterId: string, variantId: string) => Promise<void>;
  onSelectOutfit?: (characterId: string, variantId: string | null) => Promise<void>;
  onUpdateOutfitDescription?: (characterId: string, variantId: string, description: string) => Promise<void>;
  onUpdateOutfitName?: (characterId: string, variantId: string, name: string) => Promise<void>;
  /** Update character details (structured metadata) */
  onUpdateCharacterDetails?: (characterId: string, updates: {
    details?: Partial<import('@/shared/types/tti.character.types').CharacterVisualDetails>;
    visualDescription?: string;
    gender?: 'male' | 'female' | 'nonbinary' | 'unknown';
    species?: string;
  }) => Promise<void>;
  /**
   * Update book-scoped overrides for a character. Writes to
   * cnt_book_entities.overrides via /book-override endpoint. When not
   * provided, the modal hides the scope switch.
   */
  onUpdateCharacterBookOverride?: (characterId: string, patch: Record<string, unknown>) => Promise<void>;
  /**
   * Update the active variant's definition (`cnt_book_entities.variants[i]`).
   * Used by the metadata-modal to route variant-scoped detail edits (age,
   * appearance, clothing, ...) to the variant instead of the book-override
   * layer when a variant is active. When not provided, variant-scoped edits
   * fall back to the book-override path.
   */
  onUpdateCharacterVariant?: (characterId: string, variantId: string, patch: {
    name?: string;
    details?: Partial<import('@/shared/types/tti.character.types').CharacterVisualDetails>;
    visualDescriptionPrompt?: string;
    visualDescriptionPromptEnglish?: string;
  }) => Promise<void>;
  /** Mark variant details as reviewed (clears review-before-generate intercept) */
  onMarkOutfitReviewed?: (characterId: string, variantId: string | undefined) => Promise<void>;
  /** Regenerate only the optimized TTI prompt for a variant render (no TTI call). */
  onRegenerateOutfitPrompt?: (characterId: string, variantId: string | undefined) => Promise<{ success: boolean }>;
  /** Estimated credits per image */
  estimatedCreditsPerImage: number;
  /** Show extraction button (for workflows that need it) */
  showExtractButton?: boolean;
  /** Book language — passed to CharacterMetadataModal so it can resolve the locale-specific voicePhrase. */
  bookLanguage?: string;
  /**
   * Update the voice phrase in `cnt_entities.voice_config.voicePhrase[locale]`.
   * When provided, the CharacterMetadataModal "Persönlichkeit"-tab shows an
   * editable voicePhrase field.
   */
  onUpdateCharacterVoicePhrase?: (characterId: string, locale: string, phrase: string) => Promise<void>;
  /**
   * Called when the CharacterMetadataModal opens so the caller can refetch
   * entity data (e.g. freshly generated voice phrases) before the modal renders.
   */
  onRefetchCharacters?: () => Promise<void>;
}

export function CharacterIllustrationList({
  bookId,
  characters,
  onGenerate,
  onRegenerate,
  onSwap,
  onCreateVariant,
  isCharacterGenerating,
  onPromoteToBase,
  onSwapWithBase,
  onDeleteVariant,
  onDelete,
  onUpload,
  isUploading = false,
  uploadingCharacterId = null,
  onExtractCharacters,
  isExtracting = false,
  isExtractingVisual = false,
  isRefiningPersona = false,
  onCreateOutfit,
  onDeleteOutfit,
  onSelectOutfit,
  onUpdateOutfitDescription,
  onUpdateOutfitName,
  onUpdateCharacterDetails,
  onUpdateCharacterBookOverride,
  onUpdateCharacterVariant,
  onMarkOutfitReviewed,
  onRegenerateOutfitPrompt,
  estimatedCreditsPerImage,
  showExtractButton = false,
  bookLanguage,
  onUpdateCharacterVoicePhrase,
  onRefetchCharacters,
}: CharacterIllustrationListProps) {
  const { t } = useTranslation();

  // TTI model selection
  const { ttiModels, defaultModel, getCreditsForModel } = useTTIModelSelection();
  const [pendingGenerateCharacterId, setPendingGenerateCharacterId] = useState<string | null>(null);
  const [pendingIsRegenerate, setPendingIsRegenerate] = useState(false);
  const [selectedReferencePath, setSelectedReferencePath] = useState<string | undefined>(undefined);

  // Identity reference selection
  const [referenceCharacter, setReferenceCharacter] = useState<CharacterWithStatus | null>(null);

  // Variant modal state
  const [variantCharacter, setVariantCharacter] = useState<CharacterWithStatus | null>(null);
  const [isPromoting, setIsPromoting] = useState(false);

  // Character metadata modal state
  const [metadataCharacter, setMetadataCharacter] = useState<CharacterWithStatus | null>(null);
  // Pending generation params — set when review-before-generate intercept fires
  const [pendingGenerationAfterReview, setPendingGenerationAfterReview] = useState<{
    characterId: string;
    isRegenerate: boolean;
    referencePath?: string;
  } | null>(null);

  // Outfit modal state
  const [outfitCharacterId, setOutfitCharacterId] = useState<string | null>(null);

  const currentOutfitCharacter = outfitCharacterId 
    ? characters.find(c => c.id === outfitCharacterId) || null 
    : null;

  const charactersWithImages = characters.filter((c) => !!c.image?.imageUrl).length;
  const charactersGenerating = characters.filter((c) => c.isGenerating).length;
  const totalCharacters = characters.length;

  const handleOpenMetadataModal = (character: CharacterWithStatus) => {
    setMetadataCharacter(character);
    onRefetchCharacters?.();
  };

  /** Helper to start the generation process (with model selection or direct call) */
  const handleStartGeneration = (characterId: string, isRegenerate: boolean, referencePath?: string, skipReviewCheck = false) => {
    // Intercept: if the active variant's render details haven't been reviewed
    // yet, open metadata modal first. Default render (no active variant) is
    // implicitly reviewed. skipReviewCheck=true bypasses this after confirm.
    if (!skipReviewCheck) {
      const character = characters.find((c) => c.id === characterId);
      const activeVariantId = character?.activeVariantId;
      if (character && activeVariantId) {
        const activeRender = character.variantRenders?.[activeVariantId];
        if (activeRender && activeRender.detailsReviewed === false) {
          setPendingGenerationAfterReview({ characterId, isRegenerate, referencePath });
          handleOpenMetadataModal(character);
          return;
        }
      }
    }

    // Always open the model selector modal — even with one model available,
    // it surfaces the reference-image preview, the generation-preview (prompt
    // + edit-moment-details + regenerate-prompt buttons) and the credit cost
    // before the user commits. Skipping it would lose that functionality.
    if (ttiModels.length > 0) {
      setPendingGenerateCharacterId(characterId);
      setPendingIsRegenerate(isRegenerate);
      setSelectedReferencePath(referencePath);
    }
  };

  /** Handle selection of identity reference */
  const handleReferenceSelect = (referenceStoragePath: string) => {
    if (!referenceCharacter) return;
    
    const characterId = referenceCharacter.id;
    setReferenceCharacter(null);
    
    // Check if we already had a stored image (regeneration)
    const hasStoredImage = !!(referenceCharacter.image?.imageUrl || referenceCharacter.image?.storagePath);
    
    // Proceed with the selected reference
    handleStartGeneration(characterId, hasStoredImage, referenceStoragePath);
  };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-text-secondary" />
          <span className="text-sm font-medium text-text-secondary">
            {t('illustration.characters', 'Characters')}
          </span>
        </div>

        {/* Summary badges */}
        {totalCharacters > 0 && (
          <div className="flex items-center gap-2">
            {charactersWithImages > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full
                           bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-xs"
              >
                <CheckCircle2 className="w-3 h-3" />
                {charactersWithImages}/{totalCharacters}
              </span>
            )}

            {charactersGenerating > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full
                           bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 text-xs"
              >
                <Clock className="w-3 h-3 animate-pulse" />
                {charactersGenerating}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Extract characters button (shown when no characters yet) */}
      {showExtractButton && characters.length === 0 && onExtractCharacters && (
        <div className="p-4 bg-surface rounded-lg text-center space-y-3">
          <p className="text-sm text-text-secondary">
            {t(
              'illustration.extractCharactersDesc',
              'Extract characters from your story to generate reference images.'
            )}
          </p>
          <Button
            variant="cta"
            size="md"
            onClick={onExtractCharacters}
            disabled={isExtracting}
          >
            {isRefiningPersona ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t('illustration.refiningPersona', 'Refining personalities...')}
              </>
            ) : isExtractingVisual || isExtracting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t('illustration.extractingVisual', 'Extracting visuals...')}
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4 mr-2" />
                {t('illustration.extractCharacters', 'Extract Characters')}
              </>
            )}
          </Button>
        </div>
      )}

      {/* Extracting state — two-phase progress with explicit phase labels */}
      {isExtracting && characters.length === 0 && (
        <div className="space-y-2 p-3">
          <div className="flex items-center gap-2 text-text-muted">
            {isExtractingVisual ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-green-500" />
            )}
            <span className="text-sm">
              {t('illustration.phaseVisual', 'Phase 1: Extracting visual descriptions')}
            </span>
          </div>
          <div className="flex items-center gap-2 text-text-muted">
            {isRefiningPersona ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Clock className="w-4 h-4 text-text-muted/60" />
            )}
            <span className="text-sm">
              {t('illustration.phasePersona', 'Phase 2: Refining personalities')}
            </span>
          </div>
        </div>
      )}

      {/* Characters grid */}
      {characters.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {characters.map((character, index) => {
            // Check both imageUrl and storagePath - storagePath means image exists even if URL needs refresh
            const hasStoredImage = !!(character.image?.imageUrl || character.image?.storagePath);
            const hasDisplayableImage = !!character.image?.imageUrl;
            // Show "URL expired" error if storagePath exists but imageUrl is missing
            const urlExpiredError = character.image?.storagePath && !character.image?.imageUrl
              ? t('illustration.urlExpired', 'Image exists but URL expired. Regenerate to refresh.')
              : undefined;

            // Determine active variant name for the ribbon
            const activeVariant = character.activeVariantId
              ? character.variants?.find(v => v.id === character.activeVariantId)
              : undefined;
            const outfitName = activeVariant?.name ?? t('illustration.outfits.standard', 'Standard');

            return (
              <ImageGridCard
                key={character.id}
                id={character.id}
                title={character.name}
                bottomRibbonText={hasDisplayableImage ? outfitName : undefined}
                tooltipContent={
                  (character.details || character.visualDescription)
                    ? <CharacterTooltipContent character={character} />
                    : undefined
                }
                onInfoClick={
                  (character.details || character.visualDescription)
                    ? () => handleOpenMetadataModal(character)
                    : undefined
                }
                imageUrl={character.image?.imageUrl}
                isGenerating={character.isGenerating}
                error={character.error || urlExpiredError}
                onGenerate={() => {
                  const hasAnyImage =
                    !!character.defaultRender?.image
                    || !!character.image
                    || !!(character.variantRenders
                          && Object.values(character.variantRenders).some((r) => !!r?.image));

                  if (!hasDisplayableImage && hasAnyImage) {
                    // Placeholder state but character has other images -> Select Identity Reference
                    setReferenceCharacter(character);
                  } else {
                    handleStartGeneration(character.id, hasStoredImage);
                  }
                }}
                onOutfitClick={onCreateOutfit ? () => setOutfitCharacterId(character.id) : undefined}
                onCreateVariant={onCreateVariant ? () => setVariantCharacter(character) : undefined}
                showVariantButton={hasDisplayableImage && !!onCreateVariant}
                onUpload={onUpload ? () => onUpload(character.id) : undefined}
                isUploading={isUploading && uploadingCharacterId === character.id}
                onDelete={hasDisplayableImage && onDelete ? () => onDelete(character.id) : undefined}
                isPrimary={index === 0}
                badge={index === 0 ? t('illustration.protagonist', 'Protagonist') : undefined}
                costHint={!hasStoredImage ? formatCredits(defaultModel ? getCreditsForModel(defaultModel.modelName) : estimatedCreditsPerImage) : undefined}
                colorIndex={index}
              />
            );
          })}
        </div>
      )}

      {/* Empty state (when extraction completed but no characters found) */}
      {!showExtractButton && characters.length === 0 && !isExtracting && (
        <p className="text-sm text-text-muted text-center py-4">
          {t('illustration.noCharacters', 'No characters found.')}
        </p>
      )}

      {/* Identity Reference Selection Modal */}
      {referenceCharacter && (
        <CharacterIdentityPickerModal
          isOpen={!!referenceCharacter}
          onClose={() => setReferenceCharacter(null)}
          character={referenceCharacter}
          outfitName={
            (referenceCharacter.activeVariantId
              ? referenceCharacter.variants?.find(v => v.id === referenceCharacter.activeVariantId)?.name
              : undefined) || 'Default'
          }
          outfitDescription={referenceCharacter.visualDescription}
          bookId={bookId}
          onConfirm={handleReferenceSelect}
          isGenerating={referenceCharacter.isGenerating}
        />
      )}

      {/* Character Outfit Modal (Unified with Image History) */}
      {currentOutfitCharacter && (
        <CharacterOutfitModal
          bookId={bookId}
          character={currentOutfitCharacter}
          onClose={() => setOutfitCharacterId(null)}
          onCreateOutfit={async (name, description) => {
            if (!onCreateOutfit) return;
            await onCreateOutfit(currentOutfitCharacter.id, name, undefined, description);
          }}
          onDeleteOutfit={(outfitId) => 
            onDeleteOutfit ? onDeleteOutfit(currentOutfitCharacter.id, outfitId) : Promise.resolve()
          }
          onSelectOutfit={(outfitId) => 
            onSelectOutfit ? onSelectOutfit(currentOutfitCharacter.id, outfitId) : Promise.resolve()
          }
          onUpdateDescription={(outfitId, description) => 
            onUpdateOutfitDescription ? onUpdateOutfitDescription(currentOutfitCharacter.id, outfitId, description) : Promise.resolve()
          }
          onUpdateName={(outfitId, name) => 
            onUpdateOutfitName ? onUpdateOutfitName(currentOutfitCharacter.id, outfitId, name) : Promise.resolve()
          }
          onSwapImage={onSwap ? async (characterId, imageData, outfitId) => { onSwap(characterId, imageData, outfitId); } : undefined}
          onDeleteVariant={onDeleteVariant}
        />
      )}

      {/* Create Variant Modal */}
      {variantCharacter && (
        <CreateVariantModal
          isOpen={!!variantCharacter}
          onClose={() => setVariantCharacter(null)}
          currentImageStoragePath={variantCharacter.image?.storagePath || ''}
          currentImageUrl={variantCharacter.image?.imageUrl || ''}
          title={variantCharacter.name}
          bookId={bookId}
          entityType="character"
          entityId={variantCharacter.id}
          onCreateVariant={(data) => {
            if (onCreateVariant) {
              onCreateVariant(variantCharacter.id, { ...data, outfitId: variantCharacter.activeVariantId });
              setVariantCharacter(null);
            }
          }}
          onPromoteToBase={onPromoteToBase ? async (jobId) => {
            setIsPromoting(true);
            try {
              await onPromoteToBase(jobId);
              setVariantCharacter(null);
            } finally {
              setIsPromoting(false);
            }
          } : undefined}
          onSwapWithBase={onSwapWithBase ? async (variantJobId, baseJobId) => {
            setIsPromoting(true);
            try {
              await onSwapWithBase(variantJobId, baseJobId);
              setVariantCharacter(null);
            } finally {
              setIsPromoting(false);
            }
          } : undefined}
          isGenerating={isCharacterGenerating ? isCharacterGenerating(variantCharacter.id) : false}
          isPromoting={isPromoting}
          onDeleteVariant={onDeleteVariant}
        />
      )}

      {/* Character Metadata Modal */}
      {metadataCharacter && (
        <CharacterMetadataModal
          isOpen={!!metadataCharacter}
          onClose={() => {
            const pending = pendingGenerationAfterReview;
            const charId = metadataCharacter.id;
            const freshChar = characters.find((c) => c.id === charId);
            const activeVariantId = freshChar?.activeVariantId;

            setMetadataCharacter(null);
            setPendingGenerationAfterReview(null);

            // Review flow only applies to variant renders (default render is implicitly reviewed)
            if (pending && onMarkOutfitReviewed && activeVariantId) {
              onMarkOutfitReviewed(charId, activeVariantId).then(() => {
                handleStartGeneration(pending.characterId, pending.isRegenerate, pending.referencePath, true);
              });
            }
          }}
          character={
            // Use fresh character data from the list to reflect inline edits immediately
            characters.find(c => c.id === metadataCharacter.id) || metadataCharacter
          }
          onUpdateDetails={onUpdateCharacterDetails
            ? (updates) => onUpdateCharacterDetails(metadataCharacter.id, updates)
            : undefined
          }
          onUpdateBookOverride={onUpdateCharacterBookOverride
            ? (patch) => onUpdateCharacterBookOverride(metadataCharacter.id, patch)
            : undefined
          }
          onUpdateVariant={onUpdateCharacterVariant
            ? (variantId, patch) => onUpdateCharacterVariant(metadataCharacter.id, variantId, patch)
            : undefined
          }
          bookLanguage={bookLanguage}
          onUpdateVoicePhrase={onUpdateCharacterVoicePhrase
            ? (phrase) => onUpdateCharacterVoicePhrase(metadataCharacter.id, bookLanguage ?? 'de', phrase)
            : undefined
          }
          onConfirmReview={pendingGenerationAfterReview ? () => {
            // Trigger the same flow as onClose when review-before-generate is active
            const pending = pendingGenerationAfterReview;
            const charId = metadataCharacter.id;
            const freshChar = characters.find((c) => c.id === charId);
            const activeVariantId = freshChar?.activeVariantId;
            setMetadataCharacter(null);
            setPendingGenerationAfterReview(null);
            if (onMarkOutfitReviewed && activeVariantId) {
              onMarkOutfitReviewed(charId, activeVariantId).then(() => {
                handleStartGeneration(pending.characterId, pending.isRegenerate, pending.referencePath, true);
              });
            }
          } : undefined}
        />
      )}

      {/* TTI Model Selector Modal */}
      {pendingGenerateCharacterId && defaultModel && (
        <TTIModelSelectorModal
          isOpen={!!pendingGenerateCharacterId}
          onClose={() => setPendingGenerateCharacterId(null)}
          onSelect={(modelName) => {
            if (pendingGenerateCharacterId) {
              if (pendingIsRegenerate) {
                onRegenerate(pendingGenerateCharacterId, modelName, true);
              } else {
                onGenerate(pendingGenerateCharacterId, modelName, selectedReferencePath);
              }
              setPendingGenerateCharacterId(null);
              setSelectedReferencePath(undefined);
            }
          }}
          ttiModels={ttiModels}
          defaultModelName={defaultModel.modelName}
          getCreditsForModel={getCreditsForModel}
          previewContext={
            pendingGenerateCharacterId
              ? {
                  useCase: 'character-generate',
                  bookId,
                  characterId: pendingGenerateCharacterId,
                  variantId:
                    characters.find((c) => c.id === pendingGenerateCharacterId)?.activeVariantId ||
                    undefined,
                  identityRefStoragePath: selectedReferencePath,
                }
              : undefined
          }
          onRegeneratePrompt={
            pendingGenerateCharacterId && onRegenerateOutfitPrompt
              ? async () => {
                  const char = characters.find((c) => c.id === pendingGenerateCharacterId);
                  const variantId = char?.activeVariantId;
                  return onRegenerateOutfitPrompt(pendingGenerateCharacterId, variantId);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
