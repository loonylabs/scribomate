'use client';

// src/components/WorldEditor/CharacterCard.tsx
/**
 * Character card for the World Editor character list.
 * Displays character name, description, thumbnail (if available), and action buttons.
 */

import React, { useState, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { UserCircle, Pencil, Trash2, Check, X, ChevronDown, ChevronUp, ImageIcon } from 'lucide-react';
import { Button } from '@/components/design-system';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { Entity } from '@/types/ScribomateBookData';
import { GDriveImage } from '@/components/shared/GDriveImage';

interface CharacterCardProps {
  character: Entity;
  onUpdate: (entityId: string, updates: Partial<Entity>) => Promise<Entity>;
  onDelete: (entityId: string) => Promise<void>;
}

export const CharacterCard: React.FC<CharacterCardProps> = ({
  character,
  onUpdate,
  onDelete,
}) => {
  const { t } = useTranslation();

  const [isExpanded, setIsExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(character.name);
  const [editDescription, setEditDescription] = useState(character.description || '');
  const [isSaving, setIsSaving] = useState(false);
  const [thumbnailError, setThumbnailError] = useState(false);

  // Get active thumbnail URL from entity image_data
  const thumbnailUrl = useMemo(() => {
    if (!character.imageData?.images?.length) return null;
    const activeIdx = character.imageData.activeImageIndex ?? 0;
    const activeImage = character.imageData.images[activeIdx] || character.imageData.images[0];
    return activeImage?.imageUrl || null;
  }, [character.imageData]);

  const imageCount = character.imageData?.images?.length ?? 0;

  const handleSave = useCallback(async () => {
    if (!editName.trim()) return;
    try {
      setIsSaving(true);
      await onUpdate(character.id, {
        name: editName.trim(),
        description: editDescription.trim(),
      });
      setIsEditing(false);
    } catch {
      // Error handled by parent
    } finally {
      setIsSaving(false);
    }
  }, [editName, editDescription, onUpdate, character.id]);

  const handleCancel = useCallback(() => {
    setEditName(character.name);
    setEditDescription(character.description || '');
    setIsEditing(false);
  }, [character.name, character.description]);

  const handleDelete = useCallback(async () => {
    await onDelete(character.id);
  }, [onDelete, character.id]);

  if (isEditing) {
    return (
      <div className="p-4 rounded-xl border-2 border-accent-violet bg-panel space-y-3">
        <input
          type="text"
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          className="w-full px-3 py-2 border border-border rounded-lg bg-panel text-text-primary focus:outline-none focus:border-accent-violet text-sm font-semibold"
          autoFocus
          disabled={isSaving}
          placeholder={t('worldEditor.characterNamePlaceholder', 'Character name')}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSave();
            if (e.key === 'Escape') handleCancel();
          }}
        />
        <textarea
          value={editDescription}
          onChange={(e) => setEditDescription(e.target.value)}
          className="w-full px-3 py-2 border border-border rounded-lg bg-panel text-text-primary focus:outline-none focus:border-accent-violet text-sm resize-none"
          rows={3}
          disabled={isSaving}
          placeholder={t('worldEditor.characterDescriptionPlaceholder', 'Character description...')}
        />
        <div className="flex gap-2 justify-end">
          <Button variant="secondary" size="sm" onClick={handleCancel} disabled={isSaving}>
            <X className="w-3.5 h-3.5" />
          </Button>
          <Button variant="cta" size="sm" onClick={handleSave} disabled={isSaving || !editName.trim()}>
            <Check className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl border-2 border-border hover:border-border/80 bg-panel transition-all group">
      <div className="flex items-start gap-3">
        {/* Character Thumbnail / Icon */}
        <div className="w-10 h-10 rounded-full shrink-0 overflow-hidden">
          {thumbnailUrl && !thumbnailError ? (
            <GDriveImage
              src={thumbnailUrl}
              alt={character.name}
              className="w-full h-full object-cover"
              onError={() => setThumbnailError(true)}
            />
          ) : (
            <div className="w-full h-full bg-accent-violet/10 flex items-center justify-center">
              <UserCircle className="w-5 h-5 text-accent-violet" />
            </div>
          )}
        </div>

        {/* Character Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 min-w-0">
              <h4 className="text-sm font-semibold text-text-primary truncate">
                {character.name}
              </h4>
              {imageCount > 0 && (
                <RichTooltip content={t('worldEditor.characterImageCount', '{{count}} reference images', { count: imageCount })} size="compact">
                  <span className="flex items-center gap-0.5 text-[10px] text-text-muted shrink-0">
                    <ImageIcon className="w-3 h-3" />
                    {imageCount}
                  </span>
                </RichTooltip>
              )}
            </div>
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                onClick={() => {
                  setEditName(character.name);
                  setEditDescription(character.description || '');
                  setIsEditing(true);
                }}
                className="p-1 rounded hover:bg-highlight-hover text-text-muted hover:text-text-primary"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleDelete}
                className="p-1 rounded hover:bg-highlight-hover text-text-muted hover:text-red-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {character.description && (
            <>
              <p className={cn(
                'text-xs text-text-secondary mt-1',
                !isExpanded && 'line-clamp-2'
              )}>
                {character.description}
              </p>
              {character.description.length > 100 && (
                <button
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="text-xs text-accent-violet hover:underline mt-1 flex items-center gap-0.5"
                >
                  {isExpanded ? (
                    <><ChevronUp className="w-3 h-3" />{t('common.showLess', 'Show less')}</>
                  ) : (
                    <><ChevronDown className="w-3 h-3" />{t('common.showMore', 'Show more')}</>
                  )}
                </button>
              )}
            </>
          )}

          {/* Tags */}
          {character.tags && character.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {character.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-1.5 py-0.5 text-[10px] rounded-full bg-accent-violet/10 text-accent-violet"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CharacterCard;
