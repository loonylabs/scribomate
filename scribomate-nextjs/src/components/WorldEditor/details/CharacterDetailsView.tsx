'use client';

/**
 * CharacterDetailsView - Character editing view in the left column
 *
 * Shows when a character is selected from the navigation panel.
 * Includes:
 * - "Back to Overview" button
 * - GenericEntityPanel for character editing
 *
 * @since World Editor Restructure
 */

import React, { useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, User, AlertCircle } from 'lucide-react';
import { Button } from '@/components/design-system';
import { GenericEntityPanel } from '@/components/shared/panels';
import { useWorld } from '@/lib/contexts/WorldContext';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { useToast } from '@/lib/hooks/useToast';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { getActiveImageUrl } from '@/lib/utils';
import { entityToCharacter, characterToEntityData } from '@/types/ScribomateBookData';
import type { Character } from '@/types/ScribomateBookData';

interface CharacterDetailsViewProps {
  /** Character ID to display */
  characterId: string;
  /** Callback to go back to overview */
  onBack: () => void;
}

export const CharacterDetailsView: React.FC<CharacterDetailsViewProps> = ({
  characterId,
  onBack,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { showConfirm } = useConfirmDialog();
  const {
    getEntitiesByType,
    updateEntity,
    deleteEntity,
  } = useWorld();

  // Get character entities and find the selected one
  const characterEntities = getEntitiesByType('character');
  const characterEntity = useMemo(() => {
    return characterEntities.find(e => e.id === characterId);
  }, [characterEntities, characterId]);

  // Convert to Character type
  const character = useMemo<Character | null>(() => {
    if (!characterEntity) return null;
    return entityToCharacter(characterEntity);
  }, [characterEntity]);

  // All characters for the panel
  const allCharacters = useMemo<Character[]>(() => {
    return characterEntities.map(entityToCharacter);
  }, [characterEntities]);

  // Update handler
  const handleUpdateCharacter = useCallback(async (updatedCharacter: Character) => {
    const entityId = updatedCharacter._id;
    if (!entityId) return;

    try {
      const entityData = characterToEntityData(updatedCharacter);
      await updateEntity(entityId, {
        name: updatedCharacter.name,
        description: updatedCharacter.description,
        data: entityData,
      });
      toast.success(t('worldEditor.characterUpdated', 'Character updated'));
    } catch {
      toast.error(t('worldEditor.characterUpdateError', 'Failed to update character'));
    }
  }, [updateEntity, toast, t]);

  // Delete handler
  const handleDeleteCharacter = useCallback(async () => {
    if (!character) return;

    showConfirm({
      title: t('worldEditor.deleteCharacterTitle', 'Delete Character'),
      message: t('worldEditor.deleteCharacterMessage', 'Are you sure you want to delete "{{name}}"?', {
        name: character.name || 'this character',
      }),
      destructive: true,
    }, async (confirmed) => {
      if (confirmed) {
        try {
          await deleteEntity(characterId);
          toast.success(t('worldEditor.characterDeleted', 'Character deleted'));
          onBack(); // Go back to overview after deletion
        } catch {
          toast.error(t('worldEditor.characterDeleteError', 'Failed to delete character'));
        }
      }
    });
  }, [character, characterId, deleteEntity, showConfirm, toast, t, onBack]);

  // Character not found
  if (!character) {
    return (
      <div className="p-6">
        {/* Back Button */}
        <Button
          variant="secondary"
          size="sm"
          onClick={onBack}
          className="mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('worldEditor.backToOverview', 'Back to Overview')}</span>
        </Button>

        {/* Error State */}
        <div className="py-12 text-center border-2 border-dashed border-border rounded-xl">
          <AlertCircle className="w-12 h-12 text-text-muted/30 mx-auto mb-3" />
          <h4 className="text-sm font-medium text-text-muted">
            {t('worldEditor.characterNotFound', 'Character not found')}
          </h4>
          <p className="text-xs text-text-muted/70 mt-1">
            {t('worldEditor.characterNotFoundHint', 'The character may have been deleted.')}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Back Button */}
      <Button
        variant="secondary"
        size="sm"
        onClick={onBack}
        className="mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{t('worldEditor.backToOverview', 'Back to Overview')}</span>
      </Button>

      {/* Character Header */}
      <div className="flex items-center gap-3 mb-6">
        {(() => {
          const imageUrl = getActiveImageUrl(characterEntity?.imageData);
          return imageUrl ? (
            <GDriveImage
              src={imageUrl}
              alt={character.name || 'Character'}
              className="w-16 h-16 rounded-full object-cover border-2 border-border"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-violet-500/10 text-violet-500 flex items-center justify-center border-2 border-border">
              <User className="w-8 h-8" />
            </div>
          );
        })()}
        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-bold text-text-primary truncate">
            {character.name || t('worldEditor.unnamedCharacter', 'Unnamed Character')}
          </h2>
          {character.description && (
            <p className="text-sm text-text-muted line-clamp-1">{character.description}</p>
          )}
        </div>
      </div>

      {/* Character Details Panel */}
      <GenericEntityPanel
        entityType="character"
        item={character}
        allItems={allCharacters}
        isCurrentStep={false}
        hasData={true}
        title={character.name || t('worldEditor.unnamedCharacter', 'Unnamed Character')}
        onUpdateItem={handleUpdateCharacter}
        onRemoveItem={handleDeleteCharacter}
        isCollapsedExternal={false}
        onToggleCollapseExternal={() => {}}
        readOnly={false}
        imageData={characterEntity?.imageData}
      />
    </div>
  );
};

export default CharacterDetailsView;
