// src/components/shared/panels/GenericEntityPanel.tsx
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Pencil, Trash2, Package, PackageX, ArrowRightCircle, Check, UserCircle } from 'lucide-react';
import type { EntityImageData } from '@/shared/types/tti.character.types';
import { getEntityFields, getPanelConfig, hasCompressionEnabled, getCompressionConfig } from '@/lib/config/entities';
import { useEntityPanel } from '@/lib/hooks/useEntityPanel';
import { useEntityCompression } from '@/lib/hooks/useEntityCompression';
import type { Translatable } from '@/lib/config/entities/types';
import { cn } from '@/lib/utils';
import { StepIndicator } from './StepIndicator';
import { GDriveImage } from '@/components/shared/GDriveImage';
import EntityPanelViewMode from './EntityPanelViewMode';
import EntityPanelEditMode from './EntityPanelEditMode';
import { CompressionModal } from '@/components/shared/compression/CompressionModal';
import { CompressionToggle } from '@/components/shared/compression/CompressionToggle';
import { Button, IconButton } from '@/components/design-system';

/* ========== Helper: useT hook ========== */

function useT() {
  const { t } = useTranslation();
  return (value: Translatable | undefined): string => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    return t(value.i18nKey, value.default || value.i18nKey);
  };
}

/* ========== Props Interface ========== */

export interface GenericEntityPanelProps {
  // Data
  entityType: string;
  item: any | null;
  allItems?: any[];

  // UI Status
  isCurrentStep: boolean;
  hasData?: boolean;
  useCompactHeader?: boolean;
  showStatusColors?: boolean;

  // New design props
  stepNumber?: number; // For numbered step indicator (1, 2, 3...)

  // Actions
  onJumpToStep?: () => void;
  canJumpToStep?: boolean;
  onUpdateItem?: (updatedItem: any) => void;
  onRemoveItem?: () => void;
  onReorderItems?: (items: any[]) => void;

  // Controlled collapse mode (for auto-fold functionality)
  isCollapsedExternal?: boolean;
  onToggleCollapseExternal?: () => void;

  /** Read-only mode: hides edit, delete, jump, and compression buttons */
  readOnly?: boolean;

  // Overrides
  title?: string | Translatable;
  iconName?: string;

  /** Optional image data for thumbnail display in header */
  imageData?: EntityImageData | null;
}

/* ========== Component ========== */

export function GenericEntityPanel({
  entityType,
  item,
  allItems = [],
  isCurrentStep,
  hasData: hasDataProp,
  useCompactHeader = false,
  showStatusColors,
  stepNumber,
  onJumpToStep,
  canJumpToStep = false,
  onUpdateItem,
  onRemoveItem,
  onReorderItems,
  readOnly = false,
  isCollapsedExternal,
  onToggleCollapseExternal,
  title: customTitle,
  iconName: customIcon,
  imageData,
}: GenericEntityPanelProps) {
  const t = useT();

  // Get configuration
  const entityFields = getEntityFields(entityType);
  const panelCfg = getPanelConfig(entityType);

  // Get title from config or custom
  const title = customTitle
    ? typeof customTitle === 'string'
      ? customTitle
      : t(customTitle)
    : t(panelCfg.title);

  // Get icon from config or custom
  const icon = customIcon || panelCfg.icon;

  // Force hasData to be a boolean value
  const hasData = hasDataProp === undefined ? !!item : hasDataProp;

  // Get panel logic from hook
  const {
    editMode,
    editingItem,
    isCollapsed,
    startEditing,
    saveEditedItem,
    cancelEditing,
    toggleCollapse,
    setFieldValue,
  } = useEntityPanel({
    item,
    onUpdateItem,
    entityType,
    isCollapsedExternal,
    onToggleCollapseExternal,
  });

  // Get compression logic from hook
  const compressionEnabled = hasCompressionEnabled(entityType);
  const compressionConfig = getCompressionConfig(entityType);
  const {
    isCompressed,
    compressionData,
    showCompressed,
    compressEntity,
    deleteCompression,
    toggleView: toggleCompressionView,
    isCompressing
  } = useEntityCompression({
    entityType,
    item,
    onUpdateItem
  });

  // Compression modal state
  const [showCompressionModal, setShowCompressionModal] = useState(false);

  // Image thumbnail state
  const [thumbnailError, setThumbnailError] = useState(false);
  const thumbnailUrl = useMemo(() => {
    if (!imageData?.images?.length) return null;
    const activeIdx = imageData.activeImageIndex ?? 0;
    const activeImage = imageData.images[activeIdx] || imageData.images[0];
    return activeImage?.imageUrl || null;
  }, [imageData]);

  // Reset thumbnail error when URL changes (e.g., after refresh)
  useEffect(() => {
    setThumbnailError(false);
  }, [thumbnailUrl]);

  // Compression handlers
  const handleOpenCompressionModal = () => setShowCompressionModal(true);
  const handleCloseCompressionModal = () => setShowCompressionModal(false);
  const handleCompress = async (level: any) => {
    await compressEntity(level);
    handleCloseCompressionModal();
  };

  return (
    <div className="group">
      {/* Panel Header - Open design with StepIndicator */}
      {/* Using div with onClick instead of button to avoid nested button issue */}
      <div
        role="button"
        tabIndex={0}
        onClick={toggleCollapse}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') toggleCollapse(); }}
        className="w-full flex items-center gap-4 py-3 px-2 hover:bg-highlight rounded-2xl transition-all duration-300 cursor-pointer"
      >
        {/* Step Number Indicator (new design) or status dot (fallback) */}
        {stepNumber !== undefined ? (
          <StepIndicator
            stepNumber={stepNumber}
            isComplete={hasData}
            isActive={isCurrentStep}
          />
        ) : (
          <div className={cn(
            'w-6 h-6 rounded-full flex items-center justify-center border transition-colors',
            hasData ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500' : 'border-border bg-highlight text-text-muted'
          )}>
            {hasData ? <Check className="w-3 h-3" strokeWidth={3} /> : <div className="w-1.5 h-1.5 rounded-full bg-current" />}
          </div>
        )}

        {/* Optional Image Thumbnail */}
        {imageData && (
          <div className="w-8 h-8 rounded-full shrink-0 overflow-hidden">
            {thumbnailUrl && !thumbnailError ? (
              <GDriveImage
                src={thumbnailUrl}
                alt={typeof title === 'string' ? title : ''}
                className="w-full h-full object-cover"
                onError={() => setThumbnailError(true)}
              />
            ) : (
              <div className="w-full h-full bg-accent-violet/10 flex items-center justify-center">
                <UserCircle className="w-4 h-4 text-accent-violet" />
              </div>
            )}
          </div>
        )}

        {/* Title - font-serif styling matching Whiteboard */}
        <span className="font-serif text-sm font-bold text-text-primary flex-1 text-left tracking-tight">
          {title}
        </span>

        {/* Hover-only action buttons */}
        <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-all duration-300">
          {/* Jump to step button - Navigation (Violet) - always visible even in readOnly */}
          {canJumpToStep && onJumpToStep && (
            <Button
              variant="nav"
              size="icon"
              onClick={(e) => { e.stopPropagation(); onJumpToStep(); }}
              title="Jump to step"
              className="rounded-full"
            >
              <ArrowRightCircle className="w-4 h-4" />
            </Button>
          )}

          {/* Edit button */}
          {!readOnly && item && !editMode && (
            <IconButton
              variant="primary"
              size="sm"
              rounded="xl"
              onClick={(e) => { e.stopPropagation(); startEditing(); }}
              tooltip="Edit"
            >
              <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
            </IconButton>
          )}

          {/* Remove button */}
          {!readOnly && onRemoveItem && hasData && (
            <IconButton
              variant="danger"
              size="sm"
              rounded="xl"
              onClick={(e) => { e.stopPropagation(); onRemoveItem(); }}
              tooltip="Delete"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
            </IconButton>
          )}

          {/* Compression Toggle */}
          {!readOnly && compressionEnabled && isCompressed && (
            <CompressionToggle
              showCompressed={showCompressed}
              reductionPercentage={compressionData?.metrics?.reductionPercentage}
              onToggle={toggleCompressionView}
            />
          )}

          {/* Delete Compression button */}
          {!readOnly && compressionEnabled && isCompressed && (
            <IconButton
              variant="accent"
              size="sm"
              rounded="xl"
              onClick={(e) => { e.stopPropagation(); deleteCompression(); }}
              tooltip="Delete compression"
            >
              <PackageX className="w-3.5 h-3.5" strokeWidth={1.5} />
            </IconButton>
          )}

          {/* Compress button */}
          {!readOnly && compressionEnabled && !isCompressed && hasData && (
            <IconButton
              variant="primary"
              size="sm"
              rounded="xl"
              onClick={(e) => { e.stopPropagation(); handleOpenCompressionModal(); }}
              tooltip="Compress"
            >
              <Package className="w-3.5 h-3.5" strokeWidth={1.5} />
            </IconButton>
          )}
        </div>

        {/* Always visible: Status dot + Chevron */}
        <div className="flex items-center gap-2">
          {hasData && !stepNumber && (
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          )}
          <ChevronDown
            className={`w-4 h-4 text-text-muted transition-transform duration-300 ${
              !isCollapsed ? 'rotate-180' : ''
            }`}
          />
        </div>
      </div>

      {/* Panel Content - Open design with vertical line */}
      {!isCollapsed && (
        <div
          className="mt-1 border-l border-border/40 pl-4 py-2"
          style={{
            // Align vertical line with center of step indicator
            marginLeft: '1.25rem'
          }}
        >
          {editMode ? (
            /* Edit Mode */
            <EntityPanelEditMode
              entityType={entityType}
              editingItem={editingItem}
              entityFields={entityFields}
              onSave={saveEditedItem}
              onCancel={cancelEditing}
              onChangeField={setFieldValue}
            />
          ) : (
            /* View Mode */
            <EntityPanelViewMode
              entityType={entityType}
              item={item}
              entityFields={entityFields}
              isCurrentStep={isCurrentStep}
              onReorderItems={onReorderItems}
              items={allItems}
              onUpdateField={(fieldKey: string, newValue: any) => {
                if (onUpdateItem && item) {
                  const updatedItem = { ...item, [fieldKey]: newValue };
                  onUpdateItem(updatedItem);
                }
              }}
              // Compression props
              showCompressed={showCompressed}
              compressionData={compressionData}
            />
          )}
        </div>
      )}

      {/* Compression Modal */}
      {compressionEnabled && compressionConfig && (
        <CompressionModal
          visible={showCompressionModal}
          entityTitle={title}
          defaultLevel={compressionConfig.defaultLevel}
          isCompressing={isCompressing}
          onClose={handleCloseCompressionModal}
          onCompress={handleCompress}
        />
      )}
    </div>
  );
}

export default GenericEntityPanel;
