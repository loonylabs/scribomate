'use client';

// src/components/WorldEditor/WorldDetailsSection.tsx
/**
 * World details editing section - name and description with inline editing.
 * Used in the left column of the World Editor page.
 */

import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Globe2, Pencil, Check, X } from 'lucide-react';
import { Button } from '@/components/design-system';
import { useToast } from '@/lib/hooks/useToast';
import type { World } from '@/types/ScribomateBookData';

interface WorldDetailsSectionProps {
  world: World;
  onUpdate: (worldId: string, updates: Partial<World>) => Promise<World>;
}

export const WorldDetailsSection: React.FC<WorldDetailsSectionProps> = ({
  world,
  onUpdate,
}) => {
  const { t } = useTranslation();
  const toast = useToast();

  const [isEditingName, setIsEditingName] = useState(false);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [editName, setEditName] = useState(world.name);
  const [editDescription, setEditDescription] = useState(world.description || '');
  const [isSaving, setIsSaving] = useState(false);

  const handleSaveName = useCallback(async () => {
    if (!editName.trim()) {
      toast.error(t('worldManagement.renameEmptyError'));
      return;
    }
    try {
      setIsSaving(true);
      await onUpdate(world.id, { name: editName.trim() });
      setIsEditingName(false);
      toast.success(t('worldManagement.renameSuccess'));
    } catch {
      toast.error(t('worldManagement.renameError'));
    } finally {
      setIsSaving(false);
    }
  }, [editName, onUpdate, world.id, toast, t]);

  const handleSaveDescription = useCallback(async () => {
    try {
      setIsSaving(true);
      await onUpdate(world.id, { description: editDescription.trim() });
      setIsEditingDescription(false);
      toast.success(t('worldEditor.descriptionSaved', 'Description saved'));
    } catch {
      toast.error(t('worldEditor.descriptionError', 'Failed to save description'));
    } finally {
      setIsSaving(false);
    }
  }, [editDescription, onUpdate, world.id, toast, t]);

  const handleCancelName = useCallback(() => {
    setEditName(world.name);
    setIsEditingName(false);
  }, [world.name]);

  const handleCancelDescription = useCallback(() => {
    setEditDescription(world.description || '');
    setIsEditingDescription(false);
  }, [world.description]);

  return (
    <div className="space-y-6">
      {/* World Name */}
      <div>
        {isEditingName ? (
          <div className="space-y-2">
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full px-3 py-2 border-2 border-accent-violet rounded-lg bg-panel text-text-primary focus:outline-none text-xl font-bold"
              autoFocus
              disabled={isSaving}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveName();
                if (e.key === 'Escape') handleCancelName();
              }}
            />
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCancelName}
                disabled={isSaving}
              >
                <X className="w-4 h-4" />
              </Button>
              <Button
                variant="cta"
                size="sm"
                onClick={handleSaveName}
                disabled={isSaving || !editName.trim()}
              >
                <Check className="w-4 h-4" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 group">
            <Globe2 className="w-6 h-6 text-emerald-500 shrink-0" />
            <h2 className="text-2xl font-bold text-text-primary truncate flex-1">
              {world.name}
            </h2>
            <button
              onClick={() => {
                setEditName(world.name);
                setIsEditingName(true);
              }}
              className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-lg hover:bg-highlight-hover text-text-muted hover:text-text-primary"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* World Description */}
      <div>
        <label className="text-sm font-medium text-text-secondary mb-1 block">
          {t('worldEditor.description', 'Description')}
        </label>
        {isEditingDescription ? (
          <div className="space-y-2">
            <textarea
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="w-full px-3 py-2 border-2 border-accent-violet rounded-lg bg-panel text-text-primary focus:outline-none resize-none"
              rows={4}
              autoFocus
              disabled={isSaving}
              placeholder={t('worldEditor.descriptionPlaceholder', 'Describe your world...')}
              onKeyDown={(e) => {
                if (e.key === 'Escape') handleCancelDescription();
              }}
            />
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleCancelDescription}
                disabled={isSaving}
              >
                {t('bookManagement.cancel', 'Cancel')}
              </Button>
              <Button
                variant="cta"
                size="sm"
                onClick={handleSaveDescription}
                disabled={isSaving}
              >
                {t('bookManagement.save', 'Save')}
              </Button>
            </div>
          </div>
        ) : (
          <div
            className="group cursor-pointer p-3 rounded-lg border border-border hover:border-accent-violet/50 transition-colors min-h-[60px]"
            onClick={() => {
              setEditDescription(world.description || '');
              setIsEditingDescription(true);
            }}
          >
            {world.description ? (
              <p className="text-text-secondary text-sm whitespace-pre-wrap">
                {world.description}
              </p>
            ) : (
              <p className="text-text-muted text-sm italic">
                {t('worldEditor.descriptionPlaceholder', 'Describe your world...')}
              </p>
            )}
            <Pencil className="w-3.5 h-3.5 text-text-muted opacity-0 group-hover:opacity-100 transition-opacity mt-1" />
          </div>
        )}
      </div>
    </div>
  );
};

export default WorldDetailsSection;
