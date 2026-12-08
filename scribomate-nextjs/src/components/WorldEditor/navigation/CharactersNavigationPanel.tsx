'use client';

/**
 * CharactersNavigationPanel - Character list in the navigation sidepanel
 *
 * Shows a list of characters with click-to-select behavior.
 * Selecting a character shows Character Details in the left column.
 *
 * @since World Editor Restructure
 */

import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Users, Plus, User } from 'lucide-react';
import { Button } from '@/components/design-system';
import { cn, getActiveImageUrl } from '@/lib/utils';
import type { Character, Entity } from '@/types/ScribomateBookData';
import { GDriveImage } from '@/components/shared/GDriveImage';

interface CharactersNavigationPanelProps {
  /** List of characters */
  characters: Character[];
  /** Character entities (for image data) */
  characterEntities?: Entity[];
  /** Whether characters are loading */
  isLoading?: boolean;
  /** Currently selected character ID (null if none selected) */
  selectedCharacterId: string | null;
  /** Callback when a character is selected */
  onSelectCharacter: (characterId: string) => void;
  /** Callback to create a new character */
  onCreateCharacter: () => void;
  /** Whether the panel is expanded */
  isExpanded: boolean;
  /** Toggle panel expansion */
  onToggle: () => void;
}

export const CharactersNavigationPanel: React.FC<CharactersNavigationPanelProps> = ({
  characters,
  characterEntities,
  isLoading,
  selectedCharacterId,
  onSelectCharacter,
  onCreateCharacter,
  isExpanded,
  onToggle,
}) => {
  const { t } = useTranslation();

  // Get entity image URL for a character
  const getImageUrl = useCallback((characterId: string | undefined): string | null => {
    if (!characterId || !characterEntities) return null;
    const entity = characterEntities.find(e => e.id === characterId);
    return getActiveImageUrl(entity?.imageData);
  }, [characterEntities]);

  return (
    <div className="group">
      {/* Panel Header */}
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-3 py-3 px-2 hover:bg-highlight rounded-xl transition-all duration-300 cursor-pointer"
      >
        <div className={cn(
          'w-8 h-8 rounded-full flex items-center justify-center shrink-0',
          characters.length > 0
            ? 'bg-violet-500/10 text-violet-500'
            : 'bg-text-muted/10 text-text-muted'
        )}>
          <Users className="w-4 h-4" />
        </div>

        <div className="flex-1 text-left min-w-0">
          <span className="font-serif text-sm font-bold text-text-primary tracking-tight">
            {t('worldEditor.characters', 'Characters')}
          </span>
          <span className="ml-2 text-xs text-text-muted">
            ({characters.length})
          </span>
        </div>

        <ChevronDown
          className={cn(
            'w-4 h-4 text-text-muted transition-transform duration-300 shrink-0',
            isExpanded && 'rotate-180'
          )}
        />
      </button>

      {/* Panel Content (Expanded) */}
      {isExpanded && (
        <div className="mt-1 pl-4 ml-4 border-l border-border/40 space-y-2 pb-2">
          {/* Add Character Button */}
          <div className="py-1">
            <Button
              variant="cta"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                onCreateCharacter();
              }}
              className="w-full"
            >
              <Plus className="w-4 h-4" />
              <span>{t('worldEditor.addCharacter', 'Add Character')}</span>
            </Button>
          </div>

          {isLoading ? (
            <div className="py-4 text-center">
              <div className="w-5 h-5 border-2 border-accent-violet/30 border-t-accent-violet rounded-full animate-spin mx-auto" />
              <p className="text-xs text-text-muted mt-2">
                {t('worldEditor.loadingCharacters', 'Loading characters...')}
              </p>
            </div>
          ) : characters.length === 0 ? (
            /* Empty State */
            <div className="py-4 text-center">
              <Users className="w-8 h-8 text-text-muted/30 mx-auto mb-2" />
              <p className="text-xs text-text-muted">
                {t('worldEditor.noCharacters', 'No characters yet')}
              </p>
            </div>
          ) : (
            /* Character List */
            <div className="space-y-1">
              {characters.map((character) => {
                const characterId = character._id || character.name;
                const isSelected = selectedCharacterId === characterId;
                const imageUrl = getImageUrl(character._id);

                return (
                  <button
                    key={characterId}
                    type="button"
                    onClick={() => onSelectCharacter(characterId)}
                    className={cn(
                      'w-full flex items-center gap-3 py-2 px-3 rounded-lg transition-all',
                      'hover:bg-highlight-hover',
                      isSelected && 'bg-accent-violet/10 border border-accent-violet/30'
                    )}
                  >
                    {/* Character Avatar */}
                    {imageUrl ? (
                      <GDriveImage
                        src={imageUrl}
                        alt={character.name || 'Character'}
                        className="w-8 h-8 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className={cn(
                        'w-8 h-8 rounded-full flex items-center justify-center shrink-0',
                        'bg-violet-500/10 text-violet-500'
                      )}>
                        <User className="w-4 h-4" />
                      </div>
                    )}

                    {/* Character Name */}
                    <span className={cn(
                      'text-sm truncate flex-1 text-left',
                      isSelected ? 'font-semibold text-text-primary' : 'text-text-secondary'
                    )}>
                      {character.name || t('worldEditor.unnamedCharacter', 'Unnamed Character')}
                    </span>

                    {/* Selection Indicator */}
                    {isSelected && (
                      <div className="w-2 h-2 rounded-full bg-accent-violet shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CharactersNavigationPanel;
