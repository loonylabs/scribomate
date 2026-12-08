/**
 * ImageGridCard - Shared grid card component for image generation
 *
 * Used by both character illustrations and moment illustrations.
 * Displays a square placeholder/image with hover actions and title below.
 *
 * @since Multi-Character Feature v1.0
 */

'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Loader2,
  ImageIcon,
  AlertCircle,
  RefreshCw,
  Info,
  Star,
  Layers,
  Copy,
  Upload,
  Trash2,
  Shirt,
} from 'lucide-react';
import { ImagePreviewModal } from './ImagePreviewModal';
import { getCharacterColor, type CharacterColorConfig } from '@/lib/config/illustration';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { ImageActionMenu, type ImageActionMenuItem } from '@/components/shared/ExportStudio/shared/ImageActionMenu';
import { GDriveImage } from '@/components/shared/GDriveImage';

export interface ImageGridCardProps {
  /** Unique identifier */
  id: string;
  /** Display title (shown below image) */
  title: string;
  /** Optional tooltip/description for info button */
  description?: string;
  /** Optional structured ReactNode for the tooltip (overrides description-based tooltip) */
  tooltipContent?: React.ReactNode;
  /** Callback when info icon is clicked (opens metadata modal) */
  onInfoClick?: () => void;
  /** Image URL if generated */
  imageUrl?: string;
  /** Is currently generating */
  isGenerating?: boolean;
  /** Error message if generation failed */
  error?: string;
  /** Callback to generate/regenerate image. */
  onGenerate: () => void;
  /** Callback to swap image (opens history modal) */
  onSwap?: () => void;
  /** Whether to show the swap button (requires existing image) */
  showSwapButton?: boolean;
  /** Callback to create a variant (opens variant modal) */
  onCreateVariant?: () => void;
  /** Whether to show the create variant button (requires existing image) */
  showVariantButton?: boolean;
  /** Callback to manage outfits */
  onOutfitClick?: () => void;
  /** Callback to upload image */
  onUpload?: () => void;
  /** Whether upload is in progress for this card */
  isUploading?: boolean;
  /** Callback to delete image */
  onDelete?: () => void;
  /** Is generation disabled */
  disabled?: boolean;
  /** Optional badge (e.g., "Protagonist") */
  badge?: string;
  /** Show star icon for primary items */
  isPrimary?: boolean;
  /** Optional cost display (e.g., "~1,000") */
  costHint?: string;
  /** Optional color index for colored title badge (uses CHARACTER_COLORS) */
  colorIndex?: number;
  /** Optional text to display in a thin ribbon at the bottom of the image */
  bottomRibbonText?: string;
}

export function ImageGridCard({
  id,
  title,
  description,
  imageUrl,
  isGenerating = false,
  error,
  onGenerate,
  onSwap,
  showSwapButton = false,
  onCreateVariant,
  showVariantButton = false,
  onOutfitClick,
  onUpload,
  isUploading = false,
  onDelete,
  disabled = false,
  badge,
  isPrimary = false,
  costHint,
  colorIndex,
  tooltipContent: tooltipContentProp,
  onInfoClick,
  bottomRibbonText,
}: ImageGridCardProps) {
  const { t } = useTranslation();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const hasImage = !!imageUrl;
  const hasTooltip = !!(tooltipContentProp || description);

  // Get color config if colorIndex provided
  const colorConfig: CharacterColorConfig | undefined =
    colorIndex !== undefined ? getCharacterColor(colorIndex) : undefined;

  // Build tooltip content: prefer structured prop, fall back to description string
  const resolvedTooltipContent = tooltipContentProp
    ?? (description ? `${title}\n\n${description}` : title);

  // Mobile-only kebab action menu (mirrors the desktop hover overlay below)
  const mobileActions: ImageActionMenuItem[] = [
    {
      id: 'swap',
      icon: Layers,
      label: t('illustration.swapImage', 'Swap image'),
      onClick: () => onSwap?.(),
      disabled: isGenerating,
      hidden: !(showSwapButton && onSwap),
    },
    {
      id: 'outfit',
      icon: Shirt,
      label: t('illustration.manageOutfits', 'Manage Outfits'),
      onClick: () => onOutfitClick?.(),
      disabled: isGenerating,
      hidden: !onOutfitClick,
    },
    {
      id: 'variant',
      icon: Copy,
      label: t('illustration.createVariant', 'Create variant'),
      onClick: () => onCreateVariant?.(),
      disabled: isGenerating,
      hidden: !(showVariantButton && onCreateVariant),
    },
    {
      id: 'regenerate',
      icon: RefreshCw,
      label: t('illustration.regenerate', 'Regenerate'),
      onClick: () => onGenerate(),
      disabled: isGenerating,
      loading: isGenerating,
      hidden: !hasImage,
    },
    {
      id: 'upload',
      icon: Upload,
      label: t('illustration.uploadImage', 'Upload image'),
      onClick: () => onUpload?.(),
      disabled: isUploading,
      loading: isUploading,
      hidden: !onUpload || isGenerating,
    },
    {
      id: 'delete',
      icon: Trash2,
      label: t('illustration.deleteImage', 'Delete image'),
      onClick: () => onDelete?.(),
      disabled: isGenerating,
      tone: 'danger',
      hidden: !(hasImage && onDelete),
    },
  ];
  const mobileActionMenu = (
    <ImageActionMenu actions={mobileActions} className="absolute top-1 right-1 z-20" />
  );

  // Reusable action buttons block - shown on hover in both image and placeholder states (desktop only)
  const actionButtons = (
    <div
      className={`absolute -top-2 -right-2 hidden lg:flex items-center gap-1
                transition-opacity
                ${isGenerating ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
    >
      {/* Swap button */}
      {showSwapButton && onSwap && (
        <RichTooltip content={t('illustration.swapImage', 'Swap image')} size="compact">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onSwap();
          }}
          disabled={isGenerating}
          className="w-6 h-6 flex items-center justify-center
                    bg-panel border border-border rounded-full shadow-md
                    hover:bg-highlight-hover disabled:cursor-not-allowed"
          aria-label={t('illustration.swapImage', 'Swap image')}
        >
          <Layers className="w-3 h-3 text-text-secondary" />
        </button>
        </RichTooltip>
      )}

      {/* Outfit button */}
      {onOutfitClick && (
        <RichTooltip content={t('illustration.manageOutfits', 'Manage Outfits')} size="compact">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onOutfitClick();
          }}
          disabled={isGenerating}
          className="w-6 h-6 flex items-center justify-center
                    bg-panel border border-border rounded-full shadow-md
                    hover:bg-highlight-hover disabled:cursor-not-allowed text-primary"
          aria-label={t('illustration.manageOutfits', 'Manage Outfits')}
        >
          <Shirt className="w-3 h-3" />
        </button>
        </RichTooltip>
      )}

      {/* Create variant button */}
      {showVariantButton && onCreateVariant && (
        <RichTooltip content={t('illustration.createVariant', 'Create variant')} size="compact">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onCreateVariant();
          }}
          disabled={isGenerating}
          className="w-6 h-6 flex items-center justify-center
                    bg-panel border border-border rounded-full shadow-md
                    hover:bg-highlight-hover disabled:cursor-not-allowed"
          aria-label={t('illustration.createVariant', 'Create variant')}
        >
          <Copy className="w-3 h-3 text-text-secondary" />
        </button>
        </RichTooltip>
      )}

      {/* Regenerate button (only if has image) */}
      {hasImage && (
        <RichTooltip content={t('illustration.regenerateHint', 'Regenerate')} size="compact">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onGenerate();
          }}
          disabled={isGenerating}
          className="w-6 h-6 flex items-center justify-center
                    bg-panel border border-border rounded-full shadow-md
                    hover:bg-highlight-hover disabled:cursor-not-allowed"
          aria-label={t('illustration.regenerate', 'Regenerate')}
        >
          {isGenerating ? (
            <Loader2 className="w-3 h-3 animate-spin text-primary" />
          ) : (
            <RefreshCw className="w-3 h-3 text-text-secondary" />
          )}
        </button>
        </RichTooltip>
      )}

      {/* Upload button */}
      {onUpload && !isGenerating && (
        <RichTooltip content={t('illustration.uploadImage', 'Upload image')} size="compact">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onUpload();
          }}
          disabled={isUploading}
          className="w-6 h-6 flex items-center justify-center
                    bg-panel border border-border rounded-full shadow-md
                    hover:bg-highlight-hover disabled:cursor-not-allowed"
          aria-label={t('illustration.uploadImage', 'Upload image')}
        >
          {isUploading ? (
            <Loader2 className="w-3 h-3 animate-spin text-primary" />
          ) : (
            <Upload className="w-3 h-3 text-text-secondary" />
          )}
        </button>
        </RichTooltip>
      )}

      {/* Delete button (only if has image) */}
      {hasImage && onDelete && (
        <RichTooltip content={t('illustration.deleteImage', 'Delete image')} size="compact">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          disabled={isGenerating}
          className="w-6 h-6 flex items-center justify-center
                    bg-panel border border-border rounded-full shadow-md
                    hover:bg-danger/10 hover:border-danger/40 disabled:cursor-not-allowed"
          aria-label={t('illustration.deleteImage', 'Delete image')}
        >
          <Trash2 className="w-3 h-3 text-danger" />
        </button>
        </RichTooltip>
      )}
    </div>
  );

  return (
    <div className="space-y-1.5">
      {/* Thumbnail / Placeholder */}
      {hasImage ? (
        /* Generated image */
        <div className="relative group aspect-square">
          {/* Clickable thumbnail */}
          <button
            onClick={() => setIsModalOpen(true)}
            className="w-full h-full relative rounded-lg overflow-hidden border border-border
                      hover:border-primary transition-colors cursor-pointer"
          >
            {/*
             * GDriveImage wraps `imageUrl` in `mediaRefFromProxyUrl` and
             * renders a blob URL — zero Railway egress regardless of whether
             * `imageUrl` is a bare GDrive fileId, a legacy proxy URL, or a
             * non-GDrive URL (which falls through to a plain <img>).
             */}
            <GDriveImage
              src={imageUrl}
              alt={title}
              className="w-full h-full object-cover"
            />
            
            {/* Optional Bottom Ribbon */}
            {bottomRibbonText && (
              <div className="absolute bottom-0 left-0 right-0 py-px leading-[0.6] flex items-center justify-center bg-violet-600/60">
                <span className="text-[7px] text-white font-medium">
                  {bottomRibbonText}
                </span>
              </div>
            )}
          </button>

          {/* Info button - top left corner on hover */}
          {hasTooltip && (
            <div
              className={`absolute -top-2 -left-2 z-10 transition-opacity
                        ${isGenerating ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
            >
              <RichTooltip content={resolvedTooltipContent} size={tooltipContentProp ? 'default' : 'compact'}>
                <div
                  className={`w-6 h-6 flex items-center justify-center
                            bg-panel border border-border rounded-full shadow-md
                            ${onInfoClick ? 'cursor-pointer' : 'cursor-help'}`}
                  onClick={onInfoClick ? (e) => { e.stopPropagation(); onInfoClick(); } : undefined}
                >
                  <Info className="w-3 h-3 text-text-secondary pointer-events-none" />
                </div>
              </RichTooltip>
            </div>
          )}

          {/* Primary star - top left when no tooltip */}
          {isPrimary && !hasTooltip && (
            <div
              className="absolute -top-2 -left-2 w-6 h-6 flex items-center justify-center
                        bg-accent-violet border border-accent-violet/50 rounded-full shadow-md"
            >
              <Star className="w-3 h-3 text-white fill-white" />
            </div>
          )}

          {/* Action buttons - top right corner on hover (desktop) + mobile kebab */}
          {mobileActionMenu}
          {actionButtons}
        </div>
      ) : isGenerating ? (
        /* Generating state */
        <div className="aspect-square rounded-lg border border-dashed border-border/50 bg-surface/50
                      flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-violet-500" />
          <span className="text-[10px] text-text-muted">
            {t('export.generating', 'Generating...')}
          </span>
        </div>
      ) : error ? (
        /* Error state */
        <div className="aspect-square rounded-lg border border-dashed border-danger/30 bg-danger/5
                      flex flex-col items-center justify-center gap-1 p-2">
          <AlertCircle className="w-5 h-5 text-danger" />
          <span className="text-[10px] text-danger text-center line-clamp-2">
            {error}
          </span>
          <button
            onClick={() => onGenerate()}
            className="text-[10px] text-primary hover:underline"
          >
            {t('export.retry', 'Retry')}
          </button>
        </div>
      ) : (
        /* Placeholder with generate button */
        <div className="relative group aspect-square">
          <button
            onClick={() => onGenerate()}
            disabled={disabled}
            className="w-full h-full rounded-lg border border-dashed border-border/50 bg-surface/50
                      flex flex-col items-center justify-center gap-2
                      hover:bg-surface hover:border-border transition-colors cursor-pointer
                      disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ImageIcon className="w-6 h-6 text-text-muted" />
            <span className="text-[10px] text-text-muted">
              {t('export.generate', 'Generate')}
            </span>
            {costHint && (
              <span className="text-[10px] text-text-muted/70">
                ~{costHint}
              </span>
            )}
          </button>

          {/* Info button - top left corner on hover (for placeholders with description) */}
          {hasTooltip && (
            <div className="absolute -top-2 -left-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
              <RichTooltip content={resolvedTooltipContent} size={tooltipContentProp ? 'default' : 'compact'}>
                <div
                  className={`w-6 h-6 flex items-center justify-center
                            bg-panel border border-border rounded-full shadow-md
                            ${onInfoClick ? 'cursor-pointer' : 'cursor-help'}`}
                  onClick={onInfoClick ? (e) => { e.stopPropagation(); onInfoClick(); } : undefined}
                >
                  <Info className="w-3 h-3 text-text-secondary pointer-events-none" />
                </div>
              </RichTooltip>
            </div>
          )}

          {/* Primary star - top left when isPrimary */}
          {isPrimary && !hasTooltip && (
            <div
              className="absolute -top-2 -left-2 w-6 h-6 flex items-center justify-center
                        bg-accent-violet/80 border border-accent-violet/50 rounded-full shadow-md"
            >
              <Star className="w-3 h-3 text-white fill-white" />
            </div>
          )}

          {/* Action buttons - top right corner on hover (desktop) + mobile kebab */}
          {mobileActionMenu}
          {actionButtons}
        </div>
      )}

      {/* Title with optional badge */}
      <div className="flex items-center gap-1 px-1">
        {/* Title - with color if colorIndex provided */}
        {colorConfig ? (
          <span
            className={`text-xs px-1.5 py-0.5 rounded truncate flex-1 ${colorConfig.bg} ${colorConfig.text}`}
            title={title}
          >
            {title}
          </span>
        ) : (
          <p className="text-xs text-text-secondary truncate flex-1" title={title}>
            {title}
          </p>
        )}

        {/* Optional badge (e.g., "Protagonist") */}
        {badge && (
          <span className="text-[9px] text-accent-violet bg-accent-violet/10 px-1 py-0.5 rounded flex-shrink-0">
            {badge}
          </span>
        )}
      </div>

      {/* Image Preview Modal */}
      {hasImage && imageUrl && (
        <ImagePreviewModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          imageUrl={imageUrl}
          title={title}
          onRegenerate={onGenerate}
          isRegenerating={isGenerating}
          onInfoClick={onInfoClick ? () => { setIsModalOpen(false); onInfoClick(); } : undefined}
          tooltipContent={tooltipContentProp}
        />
      )}
    </div>
  );
}
