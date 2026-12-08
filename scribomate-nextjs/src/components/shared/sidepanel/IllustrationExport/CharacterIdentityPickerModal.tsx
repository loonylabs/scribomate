/**
 * CharacterIdentityPickerModal - Modal for selecting an identity reference for a new outfit
 *
 * Provides a UI similar to the Variant creation flow:
 * 1. Shows all existing images of the character as potential identity bases (Cref).
 * 2. Shows a preview of the selected reference alongside the target outfit's description.
 * 3. Triggers the generation with the chosen reference.
 */

'use client';

import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Loader2, AlertCircle, ImageIcon, Check, Shirt, Sparkles, User } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { useImageHistory, type HistoryImage } from '@/lib/hooks/illustration/useImageHistory';
import { groupImagesByBase } from '@/lib/utils/imageGrouping';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { CharacterWithStatus } from '@/lib/hooks/illustration/useCharacterIllustrations';

interface CharacterIdentityPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  character: CharacterWithStatus;
  outfitName: string;
  outfitDescription?: string;
  bookId: string;
  onConfirm: (referenceStoragePath: string) => void;
  isGenerating?: boolean;
}

export function CharacterIdentityPickerModal({
  isOpen,
  onClose,
  character,
  outfitName,
  outfitDescription,
  bookId,
  onConfirm,
  isGenerating = false,
}: CharacterIdentityPickerModalProps) {
  const { t } = useTranslation();
  
  // Use the character's primary image as default selection if available
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [selectedSourceUrl, setSelectedSourceUrl] = useState<string | null>(null);

  // Fetch all images for this character across all outfits
  const { images, isLoading, error, refetch } = useImageHistory({
    bookId,
    entityType: 'character',
    entityId: character.id,
    enabled: isOpen,
  });

  // Group images for a cleaner display (base + variants)
  const imageGroups = useMemo(() => {
    if (!images.length) return [];
    return groupImagesByBase(images);
  }, [images]);

  // Set initial selection when images are loaded
  React.useEffect(() => {
    if (images.length > 0 && !selectedSource) {
      // R40: Prefer the defaultRender image (base look) if it exists
      const defaultStoragePath = character.defaultRender?.image?.storagePath;
      const initialImg = images.find(img => img.storagePath === defaultStoragePath) || images[0];

      setSelectedSource(initialImg.storagePath);
      setSelectedSourceUrl(initialImg.signedUrl);
    }
  }, [images, selectedSource, character.defaultRender]);

  // Reset state when modal closes
  React.useEffect(() => {
    if (!isOpen) {
      setSelectedSource(null);
      setSelectedSourceUrl(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Render a single image thumbnail
  const renderImageThumb = (img: HistoryImage, isVariant: boolean = false) => {
    return (
      <div key={img.id} className="relative group/thumb flex-shrink-0 w-36">
        <button
          onClick={() => {
            setSelectedSource(img.storagePath);
            setSelectedSourceUrl(img.signedUrl);
          }}
          className={cn(
            'relative rounded-xl overflow-hidden border-2 transition-all w-full aspect-square',
            selectedSource === img.storagePath
              ? 'border-primary ring-4 ring-primary/20 scale-[0.98]'
              : isVariant
                ? 'border-amber-500/40 hover:border-amber-500/80'
                : 'border-border hover:border-primary/50'
          )}
        >
          <GDriveImage
            src={img.signedUrl}
            alt={isVariant ? `Variant` : `Image`}
            className="w-full h-full object-cover"
          />

          {/* Selection indicator */}
          {selectedSource === img.storagePath && (
            <div className="absolute inset-0 bg-primary/10 flex items-center justify-center">
              <div className="bg-primary text-white p-1 rounded-full shadow-lg">
                <Check size={16} />
              </div>
            </div>
          )}

          {/* Variant badge */}
          {isVariant && (
            <div className="absolute top-1 left-1 bg-amber-600/80 px-1 py-px rounded">
              <span className="text-[8px] text-white font-medium">V</span>
            </div>
          )}
        </button>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-panel border border-border rounded-xl shadow-xl max-w-3xl w-full h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border bg-surface/50">
          <div className="flex items-center gap-2">
            <User className="w-5 h-5 text-primary" />
            <div>
              <h2 className="text-lg font-bold text-text-primary">
                {t('illustration.outfits.selectReferenceTitle', 'Identitäts-Referenz auswählen')}
              </h2>
              <p className="text-xs text-text-muted">
                {t('illustration.outfits.selectReferenceSubtitle', 'Wähle die visuelle Basis für das Outfit: {{name}}', { name: outfitName })}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-highlight-hover transition-colors">
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          
          {/* Picker Section */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-text-secondary flex items-center gap-2">
              <ImageIcon size={16} />
              {t('illustration.outfits.availableImages', 'Verfügbare Bilder des Charakters')}
            </h3>

            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : error ? (
              <div className="flex flex-col items-center justify-center py-8 text-center bg-danger/10 border border-danger/20 rounded-lg">
                <AlertCircle className="w-8 h-8 text-danger mb-2" />
                <p className="text-sm text-danger mb-2">{error}</p>
                <Button variant="secondary" size="sm" onClick={() => refetch()}>{t('common.retry', 'Wiederholen')}</Button>
              </div>
            ) : (
              <div className="space-y-3 overflow-x-auto pb-2">
                {imageGroups.map((group) => (
                  <div
                    key={group.base.id}
                    className="rounded-lg border border-border bg-surface/30 p-2 min-w-max"
                  >
                    <div className="flex items-start gap-2">
                      {/* Base image */}
                      {renderImageThumb(group.base, false)}

                      {/* Variants */}
                      {group.variants.length > 0 && (
                        <>
                          {/* Separator */}
                          <div className="w-px h-10 bg-border self-center flex-shrink-0 mx-2" />

                          {/* Variant thumbnails */}
                          {group.variants.map((variant) =>
                            renderImageThumb(variant, true)
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Preview Section */}
          <section className="space-y-4 pt-6 border-t border-border">
            <h3 className="text-sm font-semibold text-text-secondary flex items-center gap-2">
              <Sparkles size={16} className="text-amber-500" />
              {t('illustration.outfits.generationPreview', 'Vorschau der Generierung')}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-surface/50 p-4 rounded-2xl border border-border">
              {/* Left: Chosen Identity */}
              <div className="space-y-2">
                <p className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                  {t('illustration.outfits.identityBase', 'Identitäts-Basis (Cref)')}
                </p>
                <div className="aspect-square rounded-xl overflow-hidden border border-border bg-panel">
                  {selectedSourceUrl ? (
                    <GDriveImage src={selectedSourceUrl} alt="Selected Base" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-text-muted gap-2">
                      <ImageIcon size={32} strokeWidth={1} />
                      <span className="text-xs">{t('illustration.outfits.pleaseSelect', 'Bitte ein Bild wählen')}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Outfit Description */}
              <div className="space-y-2">
                <p className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                  {t('illustration.outfits.targetLook', 'Ziel-Look (Outfit)')}
                </p>
                <div className="flex flex-col h-full gap-3">
                  <div className="bg-panel border border-border rounded-xl p-4 flex-1">
                    <h4 className="font-bold text-primary mb-1 flex items-center gap-2">
                      <Shirt size={14} />
                      {outfitName}
                    </h4>
                    <p className="text-sm text-text-secondary italic leading-relaxed">
                      "{outfitDescription}"
                    </p>
                  </div>
                  <div className="bg-amber-500/10 border border-amber-500/20 p-3 rounded-lg">
                    <p className="text-[10px] text-amber-600 dark:text-amber-400 leading-tight">
                      {t('illustration.outfits.consistencyInfo', 'Die KI wird versuchen, das Gesicht der Basis zu bewahren und nur Kleidung & Umgebung gemäß der Beschreibung anzupassen.')}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-4 border-t border-border bg-surface/50">
          <Button variant="secondary" onClick={onClose} disabled={isGenerating}>
            {t('common.cancel', 'Abbrechen')}
          </Button>
          <Button
            variant="cta"
            onClick={() => selectedSource && onConfirm(selectedSource)}
            disabled={!selectedSource || isGenerating}
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {t('illustration.generating', 'Generiere...')}
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 mr-2" />
                {t('illustration.outfits.startGeneration', 'Outfit-Bild generieren')}
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
