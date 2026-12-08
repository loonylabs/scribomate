'use client';

// src/components/WorldEditor/CharacterList.tsx
/**
 * Character list for the World Editor.
 * Loads and displays characters from cnt_entities (type='character').
 * Uses GenericEntityPanel for full character data display and editing.
 */

import React, { useCallback, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Plus, Loader2 } from 'lucide-react';
import { Button } from '@/components/design-system';
import { GenericEntityPanel } from '@/components/shared/panels';
import { useWorld } from '@/lib/contexts/WorldContext';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { useToast } from '@/lib/hooks/useToast';
import { entityToCharacter, characterToEntityData } from '@/types/ScribomateBookData';
import type { Entity, Character } from '@/types/ScribomateBookData';

interface CharacterListProps {
  worldId: string;
}

export const CharacterList: React.FC<CharacterListProps> = ({ worldId }) => {
  const { t } = useTranslation();
  const toast = useToast();
  const { showConfirm } = useConfirmDialog();
  const {
    isLoadingEntities,
    getEntitiesByType,
    createEntity,
    updateEntity,
    deleteEntity,
  } = useWorld();

  // Get character entities and convert to Character type
  const characterEntities = getEntitiesByType('character');
  const characters = useMemo<Character[]>(() => {
    return characterEntities.map(entityToCharacter);
  }, [characterEntities]);

  // Track which character panel is expanded (null = all collapsed)
  const [expandedCharacterId, setExpandedCharacterId] = useState<string | null>(null);

  const handleToggleCharacter = useCallback((characterId: string) => {
    setExpandedCharacterId(prev => prev === characterId ? null : characterId);
  }, []);

  const handleAddCharacter = useCallback(async () => {
    try {
      const newEntity = await createEntity(worldId, 'character', t('worldEditor.newCharacter', 'New Character'));
      toast.success(t('worldEditor.characterCreated', 'Character created'));
      // Auto-expand the new character for editing
      if (newEntity?.id) {
        setExpandedCharacterId(newEntity.id);
      }
    } catch {
      toast.error(t('worldEditor.characterCreateError', 'Failed to create character'));
    }
  }, [worldId, createEntity, toast, t]);

  const handleUpdateCharacter = useCallback(async (updatedCharacter: Character) => {
    const entityId = updatedCharacter._id;
    if (!entityId) return;

    try {
      // Convert Character back to Entity data format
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

  const createRemoveHandler = useCallback((character: Character) => {
    return async () => {
      const entityId = character._id;
      if (!entityId) return;

      showConfirm({
        title: t('worldEditor.deleteCharacterTitle', 'Delete Character'),
        message: t('worldEditor.deleteCharacterMessage', 'Are you sure you want to delete "{{name}}"?', {
          name: character.name || 'this character',
        }),
        destructive: true,
      }, async (confirmed) => {
        if (confirmed) {
          try {
            await deleteEntity(entityId);
            toast.success(t('worldEditor.characterDeleted', 'Character deleted'));
          } catch {
            toast.error(t('worldEditor.characterDeleteError', 'Failed to delete character'));
          }
        }
      });
    };
  }, [deleteEntity, showConfirm, toast, t]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-accent-violet" />
          <h3 className="text-lg font-semibold text-text-primary">
            {t('worldEditor.characters', 'Characters')}
          </h3>
          <span className="text-sm text-text-muted">({characters.length})</span>
        </div>
        <Button variant="cta" size="sm" onClick={handleAddCharacter}>
          <Plus className="w-4 h-4" />
          <span>{t('worldEditor.addCharacter', 'Add')}</span>
        </Button>
      </div>

      {/* Character List */}
      {isLoadingEntities ? (
        <div className="flex items-center justify-center py-8 text-text-muted gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>{t('worldEditor.loadingCharacters', 'Loading characters...')}</span>
        </div>
      ) : characters.length === 0 ? (
        <div className="text-center py-8 px-4 rounded-xl border-2 border-dashed border-border">
          <Users className="w-8 h-8 text-text-muted mx-auto mb-2" />
          <p className="text-sm text-text-muted">
            {t('worldEditor.noCharacters', 'No characters yet. Add your first character to get started.')}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {characters.map((character, index) => {
            const characterId = character._id || character.name;
            const isExpanded = expandedCharacterId === characterId;
            // Get imageData from the original entity (entityToCharacter doesn't preserve it)
            const entityImageData = characterEntities[index]?.imageData;

            return (
              <GenericEntityPanel
                key={characterId}
                entityType="character"
                item={character}
                allItems={characters}
                isCurrentStep={false}
                hasData={true}
                title={character.name}
                onUpdateItem={handleUpdateCharacter}
                onRemoveItem={createRemoveHandler(character)}
                isCollapsedExternal={!isExpanded}
                onToggleCollapseExternal={() => handleToggleCharacter(characterId)}
                readOnly={false}
                imageData={entityImageData}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CharacterList;
