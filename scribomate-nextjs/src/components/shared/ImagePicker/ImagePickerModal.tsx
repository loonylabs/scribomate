/**
 * ImagePickerModal - Generic, configurable picker for selecting images from
 * one or more sources (style references, character portraits, moment scenes).
 *
 * Replaces the previous ThumbnailReferenceModal + ImageReferenceModal pair.
 * Consumers configure which sections to expose via the `sections` prop and
 * receive selection state through two parallel buckets:
 *   - selectedStyleIds  : string[]                     (for style sections)
 *   - selectedImages    : ImageReferenceSelection[]    (for character + moment sections)
 *
 * When more than one section is configured, a tab bar lets the user switch
 * between them. With one section, no tabs are rendered.
 */

'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Check, Ban, UserRound, ImageIcon, Palette } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { createClient as createBrowserClient } from '@/lib/supabase/client';
import { THUMBNAIL_REFERENCES } from '@/lib/config/thumbnail';
import type { CharacterWithStatus } from '@/lib/hooks/illustration/useCharacterIllustrations';
import type {
  ImagePickerSection,
  ImageReferenceSelection,
  MomentImageOption,
} from './types';

const DEFAULT_MAX = 2;
const DEFAULT_BUCKET = 'thumbnail-style-references';

interface ImagePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Section configs — order determines tab order. Min 1. */
  sections: ImagePickerSection[];

  /** Style refs selection — pass when at least one 'style' section is configured */
  selectedStyleIds?: string[];
  onChangeStyleIds?: (ids: string[]) => void;
  maxStyleSelections?: number;

  /** Image (character/moment) selection — pass when 'characters' or 'moments' section configured */
  selectedImages?: ImageReferenceSelection[];
  onChangeImages?: (images: ImageReferenceSelection[]) => void;
  maxImageSelections?: number;

  title?: string;
}

export function ImagePickerModal({
  isOpen,
  onClose,
  sections,
  selectedStyleIds = [],
  onChangeStyleIds,
  maxStyleSelections = DEFAULT_MAX,
  selectedImages = [],
  onChangeImages,
  maxImageSelections = DEFAULT_MAX,
  title,
}: ImagePickerModalProps) {
  const { t } = useTranslation();
  const [localStyleIds, setLocalStyleIds] = useState<string[]>(selectedStyleIds);
  const [localImages, setLocalImages] = useState<ImageReferenceSelection[]>(selectedImages);
  const [activeTab, setActiveTab] = useState<string>(sections[0]?.id || '');

  // Sync local state when modal opens
  useEffect(() => {
    if (isOpen) {
      setLocalStyleIds(selectedStyleIds);
      setLocalImages(selectedImages);
      setActiveTab(sections[0]?.id || '');
    }
    // intentionally not depending on selectedStyleIds/selectedImages to avoid
    // resetting local edits when parent re-renders
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleConfirm = useCallback(() => {
    onChangeStyleIds?.(localStyleIds);
    onChangeImages?.(localImages);
    onClose();
  }, [localStyleIds, localImages, onChangeStyleIds, onChangeImages, onClose]);

  const activeSection = sections.find((s) => s.id === activeTab) || sections[0];

  if (!isOpen || !activeSection) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-panel border border-border rounded-xl shadow-xl max-w-6xl w-full mx-4 max-h-[85vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">
              {title || t('imagePicker.title', 'Select Images')}
            </h2>
            <SelectionCounter
              activeKind={activeSection.kind}
              styleCount={localStyleIds.length}
              imageCount={localImages.length}
              maxStyle={maxStyleSelections}
              maxImage={maxImageSelections}
            />
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-highlight-hover transition-colors"
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Tabs (only when more than one section) */}
        {sections.length > 1 && (
          <div className="flex border-b border-border shrink-0">
            {sections.map((s) => (
              <button
                key={s.id}
                onClick={() => setActiveTab(s.id)}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap',
                  activeTab === s.id
                    ? 'text-violet-400 border-b-2 border-violet-500'
                    : 'text-text-secondary hover:text-text-primary hover:bg-highlight-hover',
                )}
              >
                <SectionIcon kind={s.kind} />
                {s.label}
              </button>
            ))}
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {activeSection.kind === 'style' && (
            <StyleRefsSection
              section={activeSection}
              localSelected={localStyleIds}
              setLocalSelected={setLocalStyleIds}
              maxSelections={maxStyleSelections}
            />
          )}
          {activeSection.kind === 'characters' && (
            <CharactersSection
              characters={activeSection.characters}
              localSelected={localImages}
              setLocalSelected={setLocalImages}
              maxSelections={maxImageSelections}
            />
          )}
          {activeSection.kind === 'moments' && (
            <MomentsSection
              moments={activeSection.moments}
              localSelected={localImages}
              setLocalSelected={setLocalImages}
              maxSelections={maxImageSelections}
            />
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 p-4 border-t border-border shrink-0">
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button variant="cta" onClick={handleConfirm}>
            {t('common.confirm', 'Confirm')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Subcomponents
// ============================================================================

function SectionIcon({ kind }: { kind: ImagePickerSection['kind'] }) {
  const cls = 'h-3.5 w-3.5';
  if (kind === 'style') return <Palette className={cls} />;
  if (kind === 'characters') return <UserRound className={cls} />;
  return <ImageIcon className={cls} />;
}

function SelectionCounter({
  activeKind,
  styleCount,
  imageCount,
  maxStyle,
  maxImage,
}: {
  activeKind: ImagePickerSection['kind'];
  styleCount: number;
  imageCount: number;
  maxStyle: number;
  maxImage: number;
}) {
  const { t } = useTranslation();
  const isStyle = activeKind === 'style';
  const max = isStyle ? maxStyle : maxImage;
  const count = isStyle ? styleCount : imageCount;
  return (
    <p className="text-xs text-text-muted mt-0.5">
      {t('imagePicker.maxHint', 'Select up to {{max}}', { max })}
      {' '}&middot;{' '}
      {count}/{max}
    </p>
  );
}

// ---- Style refs section -----------------------------------------------------

function StyleRefsSection({
  section,
  localSelected,
  setLocalSelected,
  maxSelections,
}: {
  section: Extract<ImagePickerSection, { kind: 'style' }>;
  localSelected: string[];
  setLocalSelected: React.Dispatch<React.SetStateAction<string[]>>;
  maxSelections: number;
}) {
  const { t } = useTranslation();
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const references = section.references || THUMBNAIL_REFERENCES;
  const bucketName = section.bucketName || DEFAULT_BUCKET;

  useEffect(() => {
    if (references.length === 0) return;
    const filenames = references.map((r) => r.filename);
    const supabase = createBrowserClient();
    supabase.storage
      .from(bucketName)
      .createSignedUrls(filenames, 3600)
      .then(({ data }) => {
        if (!data) return;
        const urlMap: Record<string, string> = {};
        data.forEach((item, idx) => {
          if (item.signedUrl) urlMap[filenames[idx]] = item.signedUrl;
        });
        setSignedUrls(urlMap);
      });
  }, [references, bucketName]);

  const handleToggle = useCallback(
    (id: string) => {
      setLocalSelected((prev) => {
        if (prev.includes(id)) return prev.filter((x) => x !== id);
        if (prev.length >= maxSelections) return [...prev.slice(1), id];
        return [...prev, id];
      });
    },
    [maxSelections, setLocalSelected],
  );

  return (
    <>
      <button
        onClick={() => setLocalSelected([])}
        className={cn(
          'w-full flex items-center gap-3 p-3 mb-4 rounded-lg border transition-colors',
          localSelected.length === 0
            ? 'border-violet-500 bg-violet-500/10'
            : 'border-border hover:border-violet-500/40',
        )}
      >
        <div className="w-12 h-12 rounded-md bg-surface flex items-center justify-center shrink-0">
          <Ban className="w-5 h-5 text-text-muted" />
        </div>
        <span className="text-sm text-text-primary font-medium">
          {t('imagePicker.noStyleSelected', 'No style reference')}
        </span>
        {localSelected.length === 0 && <Check className="w-4 h-4 text-violet-500 ml-auto" />}
      </button>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {references.map((ref) => (
          <RefThumb
            key={ref.id}
            id={ref.id}
            label={t(ref.nameKey, ref.description)}
            imageUrl={signedUrls[ref.filename]}
            aspect="video"
            isSelected={localSelected.includes(ref.id)}
            selectionIndex={localSelected.indexOf(ref.id)}
            onClick={() => handleToggle(ref.id)}
          />
        ))}
      </div>
    </>
  );
}

// ---- Characters section -----------------------------------------------------

function CharactersSection({
  characters,
  localSelected,
  setLocalSelected,
  maxSelections,
}: {
  characters: CharacterWithStatus[];
  localSelected: ImageReferenceSelection[];
  setLocalSelected: React.Dispatch<React.SetStateAction<ImageReferenceSelection[]>>;
  maxSelections: number;
}) {
  const { t } = useTranslation();
  const withImages = useMemo(
    () => characters.filter((c) => !!(c.image?.imageUrl || c.image?.storagePath)),
    [characters],
  );
  const withoutImages = useMemo(
    () => characters.filter((c) => !(c.image?.imageUrl || c.image?.storagePath)),
    [characters],
  );

  const handleToggle = useCallback(
    (char: CharacterWithStatus) => {
      const imageUrl = char.image?.imageUrl;
      const storagePath = char.image?.storagePath;
      if (!imageUrl || !storagePath) return;
      setLocalSelected((prev) => {
        if (prev.some((c) => c.id === char.id)) return prev.filter((c) => c.id !== char.id);
        const next = prev.length >= maxSelections ? [...prev.slice(1)] : [...prev];
        next.push({
          id: char.id,
          name: char.name,
          description: char.visualDescriptionEnglish || char.visualDescription || char.name,
          storagePath,
          imageUrl,
          type: 'character',
        });
        return next;
      });
    },
    [maxSelections, setLocalSelected],
  );

  if (characters.length === 0) {
    return (
      <div className="text-center py-12">
        <UserRound className="w-10 h-10 text-text-muted mx-auto mb-3" />
        <p className="text-sm text-text-muted">
          {t('imagePicker.noCharacters', 'No characters available')}
        </p>
      </div>
    );
  }

  return (
    <>
      <ClearAllRow
        kind="image"
        selected={localSelected}
        setLocalSelected={setLocalSelected}
      />

      {withImages.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {withImages.map((char) => {
            const isSelected = localSelected.some((c) => c.id === char.id);
            const selectionIndex = localSelected.findIndex((c) => c.id === char.id);
            return (
              <RefThumb
                key={char.id}
                id={char.id}
                label={char.name}
                imageUrl={char.image!.imageUrl!}
                aspect="square"
                isSelected={isSelected}
                selectionIndex={selectionIndex}
                onClick={() => handleToggle(char)}
              />
            );
          })}
        </div>
      )}

      {withoutImages.length > 0 && (
        <>
          {withImages.length > 0 && (
            <div className="mt-3 mb-2">
              <span className="text-xs text-text-muted">
                {t('imagePicker.charactersNoImage', 'No image generated yet')}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {withoutImages.map((char) => (
              <div
                key={char.id}
                className="relative rounded-lg border border-border overflow-hidden opacity-40 cursor-not-allowed"
              >
                <div className="aspect-square bg-surface flex items-center justify-center">
                  <UserRound className="w-8 h-8 text-text-muted" />
                </div>
                <div className="p-1.5 text-center">
                  <span className="text-xs text-text-muted font-medium leading-tight line-clamp-1">
                    {char.name}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

// ---- Moments section --------------------------------------------------------

function MomentsSection({
  moments,
  localSelected,
  setLocalSelected,
  maxSelections,
}: {
  moments: MomentImageOption[];
  localSelected: ImageReferenceSelection[];
  setLocalSelected: React.Dispatch<React.SetStateAction<ImageReferenceSelection[]>>;
  maxSelections: number;
}) {
  const { t } = useTranslation();
  const grouped = useMemo(() => {
    const acc: Record<string, { sectionId: string; sectionName: string; moments: MomentImageOption[] }> = {};
    for (const m of moments) {
      if (!acc[m.sectionId]) acc[m.sectionId] = { sectionId: m.sectionId, sectionName: m.sectionName, moments: [] };
      acc[m.sectionId].moments.push(m);
    }
    return Object.values(acc);
  }, [moments]);

  const handleSelectImage = useCallback(
    (imageId: string, name: string, description: string, storagePath: string, imageUrl: string) => {
      setLocalSelected((prev) => {
        if (prev.some((c) => c.id === imageId)) return prev.filter((c) => c.id !== imageId);
        const next = prev.length >= maxSelections ? [...prev.slice(1)] : [...prev];
        next.push({ id: imageId, name, description, storagePath, imageUrl, type: 'moment' });
        return next;
      });
    },
    [maxSelections, setLocalSelected],
  );

  if (moments.length === 0) {
    return (
      <div className="text-center py-12">
        <ImageIcon className="w-10 h-10 text-text-muted mx-auto mb-3" />
        <p className="text-sm text-text-muted">
          {t('imagePicker.noMoments', 'No scene images available')}
        </p>
      </div>
    );
  }

  return (
    <>
      <ClearAllRow
        kind="image"
        selected={localSelected}
        setLocalSelected={setLocalSelected}
      />
      {grouped.map((group) => {
        const simple = group.moments.filter((m) => !m.variants?.length);
        const withVariants = group.moments.filter((m) => !!m.variants?.length);
        return (
          <div key={group.sectionId} className="mb-3">
            <p className="text-[11px] text-text-muted mb-1.5 pl-0.5">{group.sectionName}</p>

            {/* Single-image moments: grid */}
            {simple.length > 0 && (
              <div className={cn('grid grid-cols-2 sm:grid-cols-3 gap-3', withVariants.length > 0 && 'mb-2')}>
                {simple.map((moment) => {
                  const isSelected = localSelected.some((c) => c.id === moment.id);
                  const selectionIndex = localSelected.findIndex((c) => c.id === moment.id);
                  return (
                    <RefThumb
                      key={moment.id}
                      id={moment.id}
                      label={moment.title}
                      imageUrl={moment.imageUrl}
                      aspect="square"
                      isSelected={isSelected}
                      selectionIndex={selectionIndex}
                      onClick={() => handleSelectImage(moment.id, moment.title, moment.description, moment.storagePath, moment.imageUrl)}
                    />
                  );
                })}
              </div>
            )}

            {/* Moments with variants: grouped rows */}
            {withVariants.length > 0 && (
              <div className="space-y-1.5">
                {withVariants.map((moment) => (
                  <MomentVariantsRow
                    key={moment.id}
                    moment={moment}
                    localSelected={localSelected}
                    onSelectImage={handleSelectImage}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

/** Full-width row rendering base image + divider + variant thumbnails for a moment */
function MomentVariantsRow({
  moment,
  localSelected,
  onSelectImage,
}: {
  moment: MomentImageOption;
  localSelected: ImageReferenceSelection[];
  onSelectImage: (id: string, name: string, description: string, storagePath: string, imageUrl: string) => void;
}) {
  const isBaseSelected = localSelected.some((c) => c.id === moment.id);
  const baseIndex = localSelected.findIndex((c) => c.id === moment.id);

  return (
    <div className="rounded-lg border border-border bg-surface/30 p-2 space-y-1.5">
      <p className="text-xs font-medium text-text-primary px-1 truncate">{moment.title}</p>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
        <VariantPickerThumb
          imageUrl={moment.imageUrl}
          isVariant={false}
          isSelected={isBaseSelected}
          selectionIndex={baseIndex}
          tooltip={moment.title}
          onClick={() => onSelectImage(moment.id, moment.title, moment.description, moment.storagePath, moment.imageUrl)}
        />
        {(moment.variants ?? []).map((variant) => {
          const isVarSelected = localSelected.some((c) => c.id === variant.id);
          const varIndex = localSelected.findIndex((c) => c.id === variant.id);
          return (
            <VariantPickerThumb
              key={variant.id}
              imageUrl={variant.imageUrl}
              isVariant={true}
              isSelected={isVarSelected}
              selectionIndex={varIndex}
              tooltip={variant.variantPrompt || moment.title}
              onClick={() => onSelectImage(
                variant.id,
                `${moment.title} (Variant)`,
                variant.variantPrompt || moment.description,
                variant.storagePath,
                variant.imageUrl,
              )}
            />
          );
        })}
      </div>
    </div>
  );
}

/** Compact thumbnail for use in MomentVariantsRow */
function VariantPickerThumb({
  imageUrl,
  isVariant,
  isSelected,
  selectionIndex,
  tooltip,
  onClick,
}: {
  imageUrl: string;
  isVariant: boolean;
  isSelected: boolean;
  selectionIndex: number;
  tooltip: string;
  onClick: () => void;
}) {
  return (
    <RichTooltip content={tooltip} size="compact">
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'relative w-full aspect-video rounded overflow-hidden border-2 transition-all',
          isSelected
            ? 'border-violet-500 ring-2 ring-violet-500/30'
            : isVariant
              ? 'border-amber-500/40 hover:border-amber-500'
              : 'border-border hover:border-violet-500/40',
        )}
      >
        {imageUrl && (
          <GDriveImage src={imageUrl} alt={tooltip} className="w-full h-full object-cover" loading="lazy" />
        )}
        {isVariant && (
          <div className="absolute top-0 left-0 bg-amber-600/80 px-0.5 py-px rounded-br">
            <span className="text-[7px] text-white font-medium">V</span>
          </div>
        )}
        {isSelected && (
          <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-violet-500 flex items-center justify-center">
            <span className="text-[9px] font-bold text-white">{selectionIndex + 1}</span>
          </div>
        )}
      </button>
    </RichTooltip>
  );
}

// ---- Shared atoms -----------------------------------------------------------

function ClearAllRow({
  kind,
  selected,
  setLocalSelected,
}: {
  kind: 'image';
  selected: ImageReferenceSelection[];
  setLocalSelected: React.Dispatch<React.SetStateAction<ImageReferenceSelection[]>>;
}) {
  const { t } = useTranslation();
  void kind;
  return (
    <button
      onClick={() => setLocalSelected([])}
      className={cn(
        'w-full flex items-center gap-3 p-3 mb-4 rounded-lg border transition-colors',
        selected.length === 0
          ? 'border-violet-500 bg-violet-500/10'
          : 'border-border hover:border-violet-500/40',
      )}
    >
      <div className="w-12 h-12 rounded-md bg-surface flex items-center justify-center shrink-0">
        <Ban className="w-5 h-5 text-text-muted" />
      </div>
      <span className="text-sm text-text-primary font-medium">
        {t('imagePicker.noImageSelected', 'No image reference')}
      </span>
      {selected.length === 0 && <Check className="w-4 h-4 text-violet-500 ml-auto" />}
    </button>
  );
}

function RefThumb({
  id,
  label,
  imageUrl,
  aspect,
  isSelected,
  selectionIndex,
  onClick,
}: {
  id: string;
  label: string;
  imageUrl?: string;
  aspect: 'square' | 'video';
  isSelected: boolean;
  selectionIndex: number;
  onClick: () => void;
}) {
  void id;
  return (
    <button
      onClick={onClick}
      className={cn(
        'relative rounded-lg border overflow-hidden transition-all group',
        isSelected
          ? 'border-violet-500 ring-2 ring-violet-500/30'
          : 'border-border hover:border-violet-500/40',
      )}
    >
      <div className={cn(aspect === 'square' ? 'aspect-square' : 'aspect-video', 'bg-surface')}>
        {imageUrl && (
          <GDriveImage src={imageUrl} alt={label} className="w-full h-full object-cover" loading="lazy" />
        )}
      </div>
      <div className="p-1.5 text-center">
        <span className="text-xs text-text-primary font-medium leading-tight line-clamp-1">
          {label}
        </span>
      </div>
      {isSelected && (
        <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-violet-500 flex items-center justify-center">
          <span className="text-[10px] font-bold text-white">{selectionIndex + 1}</span>
        </div>
      )}
    </button>
  );
}
