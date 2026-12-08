/**
 * CharacterVariantModal — Modal for managing character appearance variants
 * (R40: renamed from CharacterOutfitModal).
 *
 * Allows users to:
 * - View all variants defined for a character (from the entity + book-entity variants[])
 * - Create new variants (via createCharacterVariant on the hook)
 * - Edit variant name and description
 * - Select the active variant (or clear selection → default render)
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Shirt,
  Plus,
  Trash2,
  Check,
  Edit2,
  X,
  User,
  Info,
  Loader2,
  ImageIcon,
} from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { CharacterWithStatus, CharacterImageSwapData } from '@/lib/hooks/illustration/useCharacterIllustrations';
import { useImageHistory, HistoryImage } from '@/lib/hooks/illustration/useImageHistory';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';

// Simple styled input components to replace missing design-system ones
const StyledInput = ({ label, value, onChange, placeholder, autoFocus }: any) => (
  <div className="space-y-1.5">
    <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
      {label}
    </label>
    <input
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      autoFocus={autoFocus}
      className="w-full bg-panel border border-border rounded-xl px-4 py-2.5 text-sm text-text-primary focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all outline-none"
    />
  </div>
);

const StyledTextArea = ({ label, value, onChange, placeholder, rows }: any) => (
  <div className="space-y-1.5">
    <label className="text-xs font-semibold text-text-secondary uppercase tracking-wider">
      {label}
    </label>
    <textarea
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      rows={rows}
      className="w-full bg-panel border border-border rounded-xl px-4 py-2.5 text-sm text-text-primary focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all outline-none resize-none"
    />
  </div>
);

/** Minimal variant shape consumed by this modal (matches hook's Character.variants). */
interface VariantDefinition {
  id: string;
  name: string;
  visualDescriptionPrompt?: string;
}

interface CharacterVariantModalProps {
  bookId: string;
  character: CharacterWithStatus;
  onClose: () => void;
  /**
   * Create a new variant definition. Returns the new variantId (or null on failure).
   * Matches the hook's `createCharacterVariant(charId, name, details?, description?)` signature
   * after a small adapter closure.
   */
  onCreateOutfit: (name: string, description: string) => Promise<void>;
  onDeleteOutfit: (variantId: string) => Promise<void>;
  onSelectOutfit: (variantId: string | null) => Promise<void>;
  onUpdateDescription: (variantId: string, description: string) => Promise<void>;
  onUpdateName: (variantId: string, name: string) => Promise<void>;
  onSwapImage?: (characterId: string, imageData: CharacterImageSwapData, variantId: string) => Promise<void>;
  onDeleteVariant?: (jobId: string) => Promise<{ success: boolean }>;
}

export const CharacterVariantModal: React.FC<CharacterVariantModalProps> = ({
  bookId,
  character,
  onClose,
  onCreateOutfit,
  onDeleteOutfit,
  onSelectOutfit,
  onUpdateDescription,
  onUpdateName,
  onSwapImage,
  onDeleteVariant,
}) => {
  const { t } = useTranslation();
  const [editingVariantId, setEditingVariantId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [swappingImageId, setSwappingImageId] = useState<string | null>(null);

  const variants: VariantDefinition[] = character.variants ?? [];
  const activeVariantId = character.activeVariantId;

  // Fetch unified image history
  const { images: rawImages, isLoading: isHistoryLoading, refetch: refetchHistory } = useImageHistory({
    bookId,
    entityType: 'character',
    entityId: character.id,
    enabled: true,
  });

  const handleStartEdit = (variant: VariantDefinition) => {
    setEditingVariantId(variant.id);
    setEditName(variant.name);
    setEditDescription(variant.visualDescriptionPrompt ?? '');
  };

  const handleSaveEdit = async () => {
    if (!editingVariantId) return;
    await onUpdateName(editingVariantId, editName);
    await onUpdateDescription(editingVariantId, editDescription);
    setEditingVariantId(null);
  };

  const handleStartCreate = () => {
    setEditName(t('illustration.outfits.newOutfitName', 'New Variant'));
    setEditDescription(character.visualDescription ?? '');
    setIsCreating(true);
  };

  const handleSaveCreate = async () => {
    await onCreateOutfit(editName, editDescription);
    setIsCreating(false);
  };

  /**
   * Swap the active image for either the default render or a named variant.
   * Pass `undefined` / empty string to target the default render; the hook's
   * `swapCharacterImage` writes the new image into `defaultRender.image` in
   * that case, or into `variantRenders[variantId].image` otherwise.
   */
  const handleSwap = async (variantId: string | undefined, img: HistoryImage) => {
    if (!onSwapImage) return;
    setSwappingImageId(img.id);
    try {
      // Empty string → treat as default render (hook's `swapCharacterImage`
      // interprets a non-empty `targetVariantId` as a specific variant).
      await onSwapImage(
        character.id,
        {
          storagePath: img.storagePath,
          imageUrl: img.signedUrl,
          prompt: img.prompt || '',
          generatedAt: img.createdAt,
        },
        variantId && variantId.length > 0 ? variantId : '',
      );
    } finally {
      setSwappingImageId(null);
    }
  };

  const handleDeleteHistoryImage = async (img: HistoryImage, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onDeleteVariant) return;
    const res = await onDeleteVariant(img.id);
    if (res.success) {
      await refetchHistory();
    }
  };

  // Build a synthetic "default" row so users can see/pick the base render too.
  type Row =
    | { kind: 'default'; id: undefined; name: string; description: string | undefined; image?: { imageUrl?: string; storagePath?: string } }
    | { kind: 'variant'; id: string; name: string; description: string | undefined; image?: { imageUrl?: string; storagePath?: string } };

  const rows: Row[] = [
    {
      kind: 'default',
      id: undefined,
      name: t('illustration.outfits.standard', 'Default'),
      description: character.visualDescription,
      image: character.defaultRender?.image,
    },
    ...variants.map((v): Row => ({
      kind: 'variant',
      id: v.id,
      name: v.name,
      description: v.visualDescriptionPrompt,
      image: character.variantRenders?.[v.id]?.image,
    })),
  ];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-panel rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden border border-border">
        {/* Header */}
        <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-surface/50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg text-primary">
              <Shirt size={20} />
            </div>
            <div>
              <h2 className="text-lg font-bold text-text-primary">
                {t('illustration.outfits.title', 'Character Variants')}
              </h2>
              <p className="text-xs text-text-muted">
                {t('illustration.outfits.subtitle', 'Manage looks for {{name}}', { name: character.name })}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-highlight-hover text-text-muted rounded-full transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          {/* Info banner */}
          <div className="bg-primary/10 border border-primary/20 p-4 rounded-xl flex gap-3">
            <Info className="text-primary shrink-0" size={18} />
            <p className="text-sm text-text-secondary leading-relaxed">
              {t('illustration.outfits.info', 'A variant is a named alternative look (e.g. "Winter", "Pyjama"). Switching the active variant changes which description and image are used for illustrations.')}
            </p>
          </div>

          {/* Variant list (default + user-defined variants) */}
          <div className="space-y-6">
            {rows.map((row) => {
              const isActive = row.kind === 'default'
                ? !activeVariantId
                : row.id === activeVariantId;
              const isEditing = row.kind === 'variant' && editingVariantId === row.id;

              // Filter images for this specific variant (or for the default render when kind=default)
              const rowImages = rawImages.filter(img =>
                row.kind === 'variant'
                  ? img.outfitId === row.id
                  : !img.outfitId
              );

              return (
                <div
                  key={row.kind === 'default' ? '__default__' : row.id}
                  className={cn(
                    'relative p-4 rounded-2xl border transition-all duration-200',
                    isActive
                      ? 'border-primary bg-primary/5 shadow-sm'
                      : 'border-border hover:border-primary/50 bg-surface/30'
                  )}
                >
                  {isEditing && row.kind === 'variant' ? (
                    <div className="space-y-4 animate-in slide-in-from-top-2 duration-200">
                      <StyledInput
                        label={t('illustration.outfits.labelName', 'Name')}
                        value={editName}
                        onChange={(e: any) => setEditName(e.target.value)}
                        placeholder="z.B. Winter Look"
                        autoFocus
                      />
                      <StyledTextArea
                        label={t('illustration.outfits.labelDescription', 'Visual Description')}
                        value={editDescription}
                        onChange={(e: any) => setEditDescription(e.target.value)}
                        placeholder={t('illustration.outfits.placeholderDescription', 'Describe the look...')}
                        rows={3}
                      />
                      <div className="flex justify-end gap-2">
                        <Button variant="secondary" onClick={() => setEditingVariantId(null)}>
                          {t('common.cancel', 'Cancel')}
                        </Button>
                        <Button variant="cta" onClick={handleSaveEdit}>
                          {t('common.save', 'Save')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4 min-w-0">
                      {/* Top Row: Info & Controls */}
                      <div className="flex gap-4 min-w-0">
                        {/* Thumbnail */}
                        <div className="w-20 h-20 rounded-xl bg-surface overflow-hidden flex-shrink-0 border border-border">
                          {row.image?.imageUrl ? (
                            <GDriveImage
                              src={row.image.imageUrl}
                              alt={row.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-text-muted">
                              <User size={24} />
                            </div>
                          )}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <h3 className="font-bold text-text-primary truncate">
                                {row.name}
                              </h3>
                              {isActive && (
                                <span className="px-2 py-0.5 bg-primary text-white text-[10px] font-bold rounded-full uppercase tracking-wider flex-shrink-0">
                                  {t('illustration.outfits.active', 'Active')}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              {!isActive && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => onSelectOutfit(row.kind === 'variant' ? row.id : null)}
                                >
                                  {t('illustration.outfits.use', 'Select')}
                                </Button>
                              )}
                            </div>
                          </div>
                          <p className="text-sm text-text-secondary line-clamp-2 italic">
                            {row.description ?? '—'}
                          </p>

                          {row.kind === 'variant' && (
                            <div className="mt-3 flex items-center gap-2 flex-wrap">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleStartEdit({
                                  id: row.id,
                                  name: row.name,
                                  visualDescriptionPrompt: row.description ?? '',
                                })}
                              >
                                <Edit2 size={14} className="mr-1.5" />
                                {t('common.edit', 'Edit')}
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => onDeleteOutfit(row.id)}
                              >
                                <Trash2 size={14} className="mr-1.5" />
                                {t('common.delete', 'Delete')}
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Bottom Row: Image History */}
                      <div className="pt-3 border-t border-border/50">
                        <div className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-3 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <ImageIcon size={14} />
                            {t('illustration.history', 'Image History')}
                          </span>
                        </div>
                        {isHistoryLoading ? (
                          <div className="flex items-center justify-center p-4">
                            <Loader2 size={24} className="animate-spin text-text-muted" />
                          </div>
                        ) : rowImages.length > 0 ? (
                          <div className="flex gap-3 overflow-x-auto pb-2 -mx-2 px-2 snap-x">
                            {rowImages.map((img) => {
                              const activeStorage = row.image?.storagePath;
                              const isImageActive = activeStorage === img.storagePath;
                              const isSwapping = swappingImageId === img.id;

                              return (
                                <div key={img.id} className="relative group flex-shrink-0 w-24 snap-start">
                                  <button
                                    onClick={() => {
                                      if (isImageActive) return;
                                      // row.id === '' for default render, variantId for variants;
                                      // handleSwap routes both through swapCharacterImage.
                                      handleSwap(row.kind === 'default' ? undefined : row.id, img);
                                    }}
                                    disabled={isImageActive || isSwapping}
                                    className={cn(
                                      'relative rounded-lg overflow-hidden border-2 transition-all w-full aspect-square',
                                      isImageActive
                                        ? 'border-primary ring-2 ring-primary/30 opacity-100 cursor-default'
                                        : 'border-border hover:border-primary/50 opacity-70 hover:opacity-100 cursor-pointer'
                                    )}
                                  >
                                    <GDriveImage
                                      src={img.signedUrl}
                                      alt="History"
                                      className="w-full h-full object-cover bg-surface"
                                    />
                                    {isSwapping && (
                                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                                        <Loader2 size={20} className="text-white animate-spin" />
                                      </div>
                                    )}
                                    {isImageActive && (
                                      <div className="absolute top-1 right-1 bg-primary text-white p-0.5 rounded-full shadow-md">
                                        <Check size={12} />
                                      </div>
                                    )}
                                    <div className={cn(
                                      'absolute bottom-0 left-0 right-0 py-px leading-[0.6] flex items-center justify-center',
                                      img.variantOf ? 'bg-amber-600/60' : 'bg-violet-600/60'
                                    )}>
                                      <span className="text-[7px] text-white font-medium">
                                        {img.variantOf
                                          ? t('illustration.variant', 'Variant')
                                          : t('illustration.baseImage', 'Base')}
                                      </span>
                                    </div>
                                  </button>

                                  {!isImageActive && onDeleteVariant && (
                                    <button
                                      onClick={(e) => handleDeleteHistoryImage(img, e)}
                                      className="absolute -top-2 -right-2 p-1.5 bg-background border border-border rounded-full text-text-muted hover:text-danger hover:border-danger hover:bg-danger/10 opacity-0 group-hover:opacity-100 transition-opacity shadow-sm z-10"
                                      title={t('common.delete', 'Delete')}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="text-center py-4 bg-surface rounded-xl border border-border/50 text-text-muted text-sm">
                            {t('illustration.noImages', 'No images yet')}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Create new variant section */}
          {isCreating ? (
            <div className="p-4 rounded-2xl border-2 border-dashed border-primary/50 bg-primary/5 space-y-4 animate-in zoom-in-95 duration-200">
              <h3 className="font-bold text-primary flex items-center gap-2">
                <Plus size={18} />
                {t('illustration.outfits.createNew', 'Create New Variant')}
              </h3>
              <StyledInput
                label={t('illustration.outfits.labelName', 'Name')}
                value={editName}
                onChange={(e: any) => setEditName(e.target.value)}
                placeholder="z.B. Winter Look"
                autoFocus
              />
              <StyledTextArea
                label={t('illustration.outfits.labelDescription', 'Visual Description (optional — base is copied)')}
                value={editDescription}
                onChange={(e: any) => setEditDescription(e.target.value)}
                rows={3}
              />
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setIsCreating(false)}>
                  {t('common.cancel', 'Cancel')}
                </Button>
                <Button variant="cta" onClick={handleSaveCreate} disabled={!editName}>
                  {t('common.create', 'Create')}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="secondary"
              className="w-full py-6 border-dashed border-2 hover:bg-surface flex flex-col items-center gap-1"
              onClick={handleStartCreate}
            >
              <Plus size={24} className="text-primary" />
              <span className="font-bold">{t('illustration.outfits.addOutfit', 'Add Variant')}</span>
              <span className="text-xs text-text-muted font-normal">
                {t('illustration.outfits.addOutfitHint', 'Copies the base description for easy editing')}
              </span>
            </Button>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border bg-surface/50 flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            {t('common.done', 'Done')}
          </Button>
        </div>
      </div>
    </div>
  );
};

// BC alias: legacy import path keeps working until all consumers migrate.
export const CharacterOutfitModal = CharacterVariantModal;
