/**
 * CharacterDetail Component
 *
 * Unified character detail view for all book creation modes.
 * Uses CharacterIllustrationList for consistent multi-character display.
 *
 * All flows use unified ExtractCharactersUnifiedUseCase with different modes:
 * - story-spark: mode='protagonist-plus' -> max 2 characters
 * - whiteboard-story: mode='all-characters' -> max 5 characters
 * - book-creator: mode='all-characters' -> max 5 characters
 */

'use client';

import React, { useCallback, useRef, useState } from 'react';
import { Users, Loader2, Wand2, Info } from 'lucide-react';
import { CharacterDataHierarchyModal } from '../navigation/CharacterDataHierarchyModal';
import { useExportStudio } from '../ExportStudioContext';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/lib/hooks/useToast';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { useImageUpload } from '@/lib/hooks/illustration/useImageUpload';
import { useTTIModelSelection } from '@/lib/hooks/illustration/useTTIModelSelection';
import { Button } from '@/components/design-system/Button';
import { CharacterIllustrationList } from '@/components/shared/sidepanel/IllustrationExport/CharacterIllustrationList';
import { TTIModelSelectorModal } from '@/components/shared/sidepanel/IllustrationExport/TTIModelSelectorModal';
import type { ImageSwapData } from '@/components/shared/sidepanel/IllustrationExport/ImageSwapModal';
import type { CreateVariantData } from '@/components/shared/sidepanel/IllustrationExport/CreateVariantModal';

import { apiFetch } from '@/lib/api/apiFetch';
export function CharacterDetail() {
  const { t } = useTranslation();
  const toast = useToast();
  const { confirmAsync } = useConfirmDialog();
  const { bookId, bookLanguage, characterIllustrations, illustration, sections } = useExportStudio();
  const { uploadCharacterImage, isUploading, uploadingCharacterId } = useImageUpload();
  const { ttiModels, defaultModel, getCreditsForModel } = useTTIModelSelection();
  const uploadFileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTargetCharacterId, setUploadTargetCharacterId] = useState<string | null>(null);
  const [pendingVariant, setPendingVariant] = useState<{ characterId: string; data: CreateVariantData } | null>(null);
  const [isHierarchyModalOpen, setIsHierarchyModalOpen] = useState(false);

  // Upload image handler — opens file picker for a specific character
  const handleUploadClick = useCallback((characterId: string) => {
    setUploadTargetCharacterId(characterId);
    if (uploadFileInputRef.current) {
      uploadFileInputRef.current.value = '';
      uploadFileInputRef.current.click();
    }
  }, []);

  // Handle file selection from the hidden input
  const handleUploadFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTargetCharacterId || !characterIllustrations) {
      setUploadTargetCharacterId(null);
      return;
    }

    const result = await uploadCharacterImage(bookId, uploadTargetCharacterId, file);
    if (result) {
      // Update client-side state via swapCharacterImage
      await characterIllustrations.swapCharacterImage(uploadTargetCharacterId, {
        storagePath: result.storagePath,
        imageUrl: result.imageUrl,
        prompt: 'User upload',
        generatedAt: result.generatedAt,
      });
    }
    setUploadTargetCharacterId(null);
  }, [bookId, uploadTargetCharacterId, uploadCharacterImage, characterIllustrations]);

  // Extract characters handler
  const handleExtractCharacters = useCallback(async () => {
    if (!characterIllustrations) return;

    const storyContext = illustration.storyContext;
    const storyTitle = illustration.storyTitle || 'Untitled Story';
    const sectionData = sections.map((s) => ({
      title: s.name,
      content: s.selectedDraft?.content || '',
    }));

    await characterIllustrations.extractCharacters({
      storyTitle,
      premise: storyContext?.premise || '',
      sections: sectionData,
      mainCharacter: storyContext?.mainCharacter,
      supportingCharacters: storyContext?.supportingCharacters,
    });
  }, [characterIllustrations, illustration.storyTitle, illustration.storyContext, sections]);

  // Delete image handler (with confirmation)
  const handleDelete = useCallback(async (characterId: string) => {
    if (!characterIllustrations) return;
    const confirmed = await confirmAsync({
      title: t('illustration.deleteImageTitle', 'Delete Image?'),
      message: t('illustration.deleteCharacterImageMessage', 'The character image will be permanently removed. Existing moment images using this character are not affected.'),
      confirmText: t('common.delete', 'Delete'),
      destructive: true,
    });
    if (!confirmed) return;
    await characterIllustrations.deleteCharacterImage(characterId);
  }, [characterIllustrations, confirmAsync, t]);

  // Swap image handler
  const handleSwap = useCallback(async (characterId: string, imageData: ImageSwapData, targetOutfitId?: string) => {
    if (!characterIllustrations) return;

    try {
      await characterIllustrations.swapCharacterImage(characterId, {
        storagePath: imageData.storagePath,
        imageUrl: imageData.imageUrl,
        prompt: imageData.prompt,
        generatedAt: imageData.generatedAt,
      }, targetOutfitId);

      toast.success(t('illustration.imageSwapped', 'Image swapped'));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Swap failed';
      toast.error(message);
    }
  }, [characterIllustrations, t, toast]);

  // Create variant handler — opens TTI model selector first, then executes
  const handleCreateVariant = useCallback((characterId: string, data: CreateVariantData) => {
    setPendingVariant({ characterId, data });
  }, []);

  const finalizeVariantCreation = useCallback(async (modelName: string) => {
    if (!pendingVariant || !characterIllustrations) return;
    const { characterId, data } = pendingVariant;
    setPendingVariant(null);
    try {
      await characterIllustrations.createCharacterImageVariant(characterId, {
        sourceImageStoragePath: data.sourceImageStoragePath,
        variationPrompt: data.variationPrompt,
        variantId: data.outfitId,
        ttiModel: modelName,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Variant creation failed';
      toast.error(message);
    }
  }, [pendingVariant, characterIllustrations, toast]);

  // Promote variant to base handler
  const handlePromoteToBase = useCallback(async (jobId: string) => {
    try {
      const response = await apiFetch('/api/images/promote-to-base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to promote variant');
      }

      toast.success(t('illustration.promotedToBase', 'Variant promoted to base image'));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Promote failed';
      toast.error(message);
    }
  }, [toast, t]);

  // Swap variant with base handler
  const handleSwapWithBase = useCallback(async (variantJobId: string, baseJobId: string) => {
    try {
      const response = await apiFetch('/api/images/promote-to-base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: variantJobId, mode: 'swap', baseJobId }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to swap variant with base');
      }

      toast.success(t('illustration.swappedWithBase', 'Variant swapped with base image'));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Swap failed';
      toast.error(message);
    }
  }, [toast, t]);

  // Delete variant handler (with confirmation)
  const handleDeleteVariant = useCallback(async (jobId: string) => {
    const confirmed = await confirmAsync({
      title: t('illustration.deleteImageTitle', 'Delete Image?'),
      message: t('illustration.deleteImageMessage', 'The image will be permanently removed. Billing records are preserved.'),
      confirmText: t('common.delete', 'Delete'),
      destructive: true,
    });
    if (!confirmed) return { success: false };

    try {
      const response = await apiFetch(`/api/images/delete-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'variant', bookId, jobId }),
      });

      const data = await response.json();

      if (response.status === 409 && data.error?.code === 'HAS_VARIANTS') {
        toast.error(t('illustration.errors.hasVariants', 'This image has variants. Promote a variant to base first, then delete.'));
        return { success: false };
      }

      if (!response.ok || !data.success) {
        const errorMsg = typeof data.error === 'string' ? data.error : data.error?.message || 'Failed to delete image';
        throw new Error(errorMsg);
      }

      toast.success(t('illustration.imageDeleted', 'Image deleted'));
      return { success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Delete failed';
      toast.error(message);
      return { success: false };
    }
  }, [confirmAsync, toast, t]);

  // Guard: characterIllustrations should always be available now
  if (!characterIllustrations) {
    return (
      <div className="h-full flex items-center justify-center text-text-muted">
        {t('export.loadingCharacters', 'Loading...')}
      </div>
    );
  }

  // Not started yet - show extract characters button (Auto-Pilot is in the sidepanel)
  if (!illustration.isStarted && characterIllustrations.characters.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 p-6">
        <Wand2 className="h-12 w-12 text-violet-500" />
        <h2 className="text-xl font-semibold text-text-primary">
          {t('export.extractCharactersTitle', 'Extract Characters')}
        </h2>
        <p className="text-text-muted text-center max-w-md">
          {t(
            'export.extractCharactersDescription',
            'Analyze your story to identify characters and create reference images for consistent illustrations.'
          )}
        </p>
        <Button
          variant="primary"
          size="lg"
          onClick={async () => {
            await illustration.startIllustrationFlow();
            await handleExtractCharacters();
          }}
          disabled={illustration.isStarting || characterIllustrations.isExtracting}
        >
          {illustration.isStarting || characterIllustrations.isExtracting ? (
            <Loader2 className="h-5 w-5 animate-spin mr-2" />
          ) : (
            <Wand2 className="h-5 w-5 mr-2" />
          )}
          {illustration.isStarting
            ? t('export.analyzing', 'Analyzing...')
            : characterIllustrations.isRefiningPersona
              ? t('export.refiningPersona', 'Refining personalities...')
              : characterIllustrations.isExtractingVisual || characterIllustrations.isExtracting
                ? t('export.extractingVisual', 'Extracting visuals...')
                : t('export.startCharacterExtraction', 'Extract Characters')}
        </Button>
      </div>
    );
  }

  // Show character list
  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex-shrink-0 px-6 py-2 border-b border-border">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-violet-500" />
          <h2 className="text-base font-semibold text-text-primary">
            {t('export.characters', 'Characters')}
          </h2>
          <button
            type="button"
            onClick={() => setIsHierarchyModalOpen(true)}
            className="ml-auto p-1 rounded hover:bg-highlight-hover text-text-muted hover:text-text-primary transition-colors"
            aria-label={t('export.charactersDataInfo', 'Character data hierarchy info')}
            title={t('export.charactersDataInfoTitle', 'Where does each character field live? (R40)')}
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <CharacterIllustrationList
          bookId={bookId}
          characters={characterIllustrations.characters}
          onGenerate={characterIllustrations.generateCharacterImage}
          onRegenerate={(id, model) => characterIllustrations.regenerateCharacterImage(id, model, true)}
          onSwap={handleSwap}
          onCreateVariant={handleCreateVariant}
          isCharacterGenerating={characterIllustrations.isCharacterGenerating}
          onPromoteToBase={handlePromoteToBase}
          onSwapWithBase={handleSwapWithBase}
          onDeleteVariant={handleDeleteVariant}
          onDelete={handleDelete}
          onUpload={handleUploadClick}
          isUploading={isUploading}
          uploadingCharacterId={uploadingCharacterId}
          onExtractCharacters={handleExtractCharacters}
          isExtracting={characterIllustrations.isExtracting}
          isExtractingVisual={characterIllustrations.isExtractingVisual}
          isRefiningPersona={characterIllustrations.isRefiningPersona}
          onCreateOutfit={characterIllustrations.createCharacterVariant}
          onDeleteOutfit={characterIllustrations.deleteCharacterVariant}
          onSelectOutfit={characterIllustrations.selectCharacterVariant}
          onUpdateOutfitDescription={(charId, variantId, description) =>
            characterIllustrations.updateCharacterVariant(charId, variantId, { visualDescriptionPrompt: description })
          }
          onUpdateOutfitName={(charId, variantId, name) =>
            characterIllustrations.updateCharacterVariant(charId, variantId, { name })
          }
          onUpdateCharacterDetails={characterIllustrations.updateCharacterDetails}
          onUpdateCharacterBookOverride={characterIllustrations.updateCharacterBookOverride}
          onUpdateCharacterVoicePhrase={characterIllustrations.updateCharacterVoicePhrase}
          onRefetchCharacters={characterIllustrations.refetchCharacters}
          onUpdateCharacterVariant={characterIllustrations.updateCharacterVariant}
          bookLanguage={bookLanguage}
          onMarkOutfitReviewed={characterIllustrations.markVariantDetailsReviewed}
          onRegenerateOutfitPrompt={characterIllustrations.regenerateVariantRenderPrompt}
          estimatedCreditsPerImage={characterIllustrations.estimatedCredits}
          showExtractButton={characterIllustrations.characters.length === 0}
        />
      </div>

      {/* Hidden file input for character image upload */}
      <input
        ref={uploadFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleUploadFileChange}
      />

      {/* TTI Model Selector Modal (for variant generation) */}
      {pendingVariant && defaultModel && (
        <TTIModelSelectorModal
          isOpen={!!pendingVariant}
          onClose={() => setPendingVariant(null)}
          onSelect={(modelName) => finalizeVariantCreation(modelName)}
          ttiModels={ttiModels}
          defaultModelName={defaultModel.modelName}
          getCreditsForModel={getCreditsForModel}
          previewContext={{
            useCase: 'character-variant',
            bookId,
            characterId: pendingVariant.characterId,
            sourceImageStoragePath: pendingVariant.data.sourceImageStoragePath,
            variationPrompt: pendingVariant.data.variationPrompt,
            variantId: pendingVariant.data.outfitId,
          }}
          sourceImagePreview={
            pendingVariant.data.sourceImageUrl
              ? { imageUrl: pendingVariant.data.sourceImageUrl }
              : undefined
          }
        />
      )}

      {/* R40 character-data hierarchy manual — opened from the info-icon in
          the header. Modal is the right pattern here (large tables, needs
          stable viewport, ESC/backdrop to close). */}
      <CharacterDataHierarchyModal
        isOpen={isHierarchyModalOpen}
        onClose={() => setIsHierarchyModalOpen(false)}
      />
    </div>
  );
}
