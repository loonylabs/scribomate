'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X, Trash2 } from 'lucide-react';
import { useToast } from '@/lib/hooks/useToast';
import { cn } from '@/lib/utils';
import { Button } from '@/components/design-system';
import { logger } from '@/lib/logging';
import type { CollectionWithItemCount, CollectionType } from '@/types/collection.types';

interface CollectionFormDialogProps {
  mode: 'create' | 'edit';
  collection?: CollectionWithItemCount;
  onClose: () => void;
  onSaved: () => void;
  onDelete?: (collectionId: string) => Promise<void>;
  onCreate?: (title: string, options?: { description?: string; collectionType?: CollectionType }) => Promise<unknown>;
  onUpdate?: (collectionId: string, updates: { title?: string; description?: string; collectionType?: CollectionType }) => Promise<unknown>;
}

export const CollectionFormDialog: React.FC<CollectionFormDialogProps> = ({
  mode,
  collection,
  onClose,
  onSaved,
  onDelete,
  onCreate,
  onUpdate,
}) => {
  const { t } = useTranslation();
  const toast = useToast();

  const [title, setTitle] = useState(collection?.title || '');
  const [description, setDescription] = useState(collection?.description || '');
  const [collectionType, setCollectionType] = useState<CollectionType>(
    collection?.collectionType || 'thematic'
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEdit = mode === 'edit';

  const handleSubmit = async () => {
    if (!title.trim()) {
      toast.error(t('plotManagement.collectionForm.titleRequired', 'Title is required'));
      return;
    }

    try {
      setIsSubmitting(true);

      if (isEdit && collection && onUpdate) {
        await onUpdate(collection.id, {
          title: title.trim(),
          description: description.trim(),
          collectionType,
        });
        toast.success(t('plotManagement.collectionForm.editSuccess', 'Collection updated'));
      } else if (onCreate) {
        await onCreate(title.trim(), {
          description: description.trim() || undefined,
          collectionType,
        });
        toast.success(t('plotManagement.collectionForm.createSuccess', 'Collection created'));
      }

      onSaved();
    } catch (error) {
      logger.error(`Failed to ${mode} collection`, { context: 'CollectionFormDialog', error: String(error) });
      toast.error(
        isEdit
          ? t('plotManagement.collectionForm.editError', 'Failed to save changes')
          : t('plotManagement.collectionForm.createError', 'Failed to create collection')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!collection || !onDelete) return;
    try {
      setIsSubmitting(true);
      await onDelete(collection.id);
      toast.success(t('plotManagement.collectionForm.deleteSuccess', 'Collection deleted'));
      onClose();
    } catch (error) {
      logger.error('Failed to delete collection', { context: 'CollectionFormDialog', error: String(error) });
      toast.error(t('plotManagement.collectionForm.deleteError', 'Failed to delete'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-panel rounded-2xl shadow-2xl flex flex-col animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <h2 className="text-xl font-bold text-text-primary">
            {isEdit
              ? t('plotManagement.collectionForm.editTitle', 'Edit Collection')
              : t('plotManagement.collectionForm.createTitle', 'New Collection')}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-highlight-hover transition-colors">
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Form */}
        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* Title */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              {t('plotManagement.collectionForm.titleLabel', 'Title')} *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('plotManagement.collectionForm.titlePlaceholder', 'Collection name...')}
              className="w-full px-4 py-2.5 border-2 border-border rounded-xl bg-panel text-text-primary placeholder-text-muted focus:outline-none focus:border-cyan-500 transition-colors"
              autoFocus
              disabled={isSubmitting}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) handleSubmit();
                if (e.key === 'Escape') onClose();
              }}
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">
              {t('plotManagement.collectionForm.descriptionLabel', 'Description')}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('plotManagement.collectionForm.descriptionPlaceholder', 'What is this collection about?')}
              rows={3}
              className="w-full px-4 py-2.5 border-2 border-border rounded-xl bg-panel text-text-primary placeholder-text-muted focus:outline-none focus:border-cyan-500 transition-colors resize-none"
              disabled={isSubmitting}
            />
          </div>

          {/* Collection Type */}
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              {t('plotManagement.collectionForm.typeLabel', 'Type')}
            </label>
            <div className="flex gap-3">
              <label className={cn(
                'flex-1 flex items-center gap-2 p-3 rounded-xl border-2 cursor-pointer transition-all',
                collectionType === 'thematic'
                  ? 'border-cyan-500 bg-cyan-500/10'
                  : 'border-border hover:border-cyan-500/40'
              )}>
                <input
                  type="radio"
                  name="collectionType"
                  value="thematic"
                  checked={collectionType === 'thematic'}
                  onChange={() => setCollectionType('thematic')}
                  className="sr-only"
                  disabled={isSubmitting}
                />
                <div>
                  <div className="text-sm font-medium text-text-primary">
                    {t('plotManagement.collectionForm.thematic', 'Thematic')}
                  </div>
                  <div className="text-xs text-text-muted">
                    {t('plotManagement.collectionForm.thematicDesc', 'Unordered group')}
                  </div>
                </div>
              </label>
              <label className={cn(
                'flex-1 flex items-center gap-2 p-3 rounded-xl border-2 cursor-pointer transition-all',
                collectionType === 'sequential'
                  ? 'border-cyan-500 bg-cyan-500/10'
                  : 'border-border hover:border-cyan-500/40'
              )}>
                <input
                  type="radio"
                  name="collectionType"
                  value="sequential"
                  checked={collectionType === 'sequential'}
                  onChange={() => setCollectionType('sequential')}
                  className="sr-only"
                  disabled={isSubmitting}
                />
                <div>
                  <div className="text-sm font-medium text-text-primary">
                    {t('plotManagement.collectionForm.sequential', 'Sequential')}
                  </div>
                  <div className="text-xs text-text-muted">
                    {t('plotManagement.collectionForm.sequentialDesc', 'Ordered playlist')}
                  </div>
                </div>
              </label>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3 px-6 py-4 border-t border-border">
          {isEdit && onDelete && (
            <Button
              variant="danger"
              size="md"
              onClick={handleDelete}
              disabled={isSubmitting}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
          <div className="flex-1" />
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            disabled={isSubmitting}
          >
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            variant="cta"
            size="md"
            onClick={handleSubmit}
            disabled={isSubmitting || !title.trim()}
            isLoading={isSubmitting}
          >
            {isSubmitting
              ? (isEdit
                  ? t('plotManagement.collectionForm.saving', 'Saving...')
                  : t('plotManagement.collectionForm.creating', 'Creating...'))
              : (isEdit
                  ? t('plotManagement.collectionForm.save', 'Save')
                  : t('plotManagement.collectionForm.create', 'Create'))}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
};

