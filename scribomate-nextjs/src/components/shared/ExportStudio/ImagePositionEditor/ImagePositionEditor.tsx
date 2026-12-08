/**
 * ImagePositionEditor Component
 *
 * Fullscreen overlay for positioning images in exports.
 * Provides drag-and-drop interface with AI-suggested positions
 * and sentence-level snap zones.
 *
 * Supports two modes:
 * - Simple: Position images only (PDF-focused)
 * - Advanced: Position images + configure animations (Video-focused)
 *
 * @since PDF Image Positioning Feature v1.0
 * @updated Sentence-Level Snap Zones + Manual Moments v2.0
 * @updated Video Animation Editor v3.0
 */

'use client';

import React, { useState, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  useSensor,
  useSensors,
  PointerSensor,
  TouchSensor,
  type DragStartEvent,
  type DragEndEvent,
  type Modifier,
} from '@dnd-kit/core';
import { X, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SectionTextWithSnapZones, extractSnapPointKey } from './SectionTextWithSnapZones';
import { DraggableImage, type ImageState } from './DraggableImage';
import { getPrioritizedSectionContent } from '@/lib/utils/content.utils';
import { useAiSuggestedPositions } from '@/lib/hooks/illustration/useAiSuggestedPositions';
import type { IllustrationData } from '@/shared/types/tti.types';
import type {
  SectionMoment,
  MomentPlacement,
} from '@/shared/types/tti.moment.types';
import { isSectionIllustration } from '@/shared/types/tti.moment.helpers';
import type { BookSection } from '@/types/ScribomateBookData';
import { RichTooltip } from '@/components/shared/RichTooltip';
import { GDriveImage } from '@/components/shared/GDriveImage';
import {
  ImagePickerModal,
  type ImageReferenceSelection,
  type MomentImageOption,
} from '@/components/shared/ImagePicker';


export interface ImagePositionEditorProps {
  /** Whether the editor is visible */
  visible: boolean;
  /** Available sections */
  sections: BookSection[];
  /** Illustration data */
  illustrationData: IllustrationData | null;
  /** Selected moments per section */
  selectedMoments: Record<string, string[]>;
  /** Confirmed moment placements */
  momentPlacements: Record<string, MomentPlacement>;
  /** Empty snap points per section */
  emptySnapPoints: Record<string, string[]>;
  /** Set a moment's placement */
  setMomentPlacement: (sectionId: string, momentId: string, afterParagraphIndex: number, snapPointKey?: string) => void;
  /** Clear a moment's placement */
  clearMomentPlacement: (momentId: string) => void;
  /** Add an empty snap point for a section */
  addEmptySnapPoint: (sectionId: string, snapPointKey: string) => void;
  /** Remove an empty snap point from a section */
  removeEmptySnapPoint: (sectionId: string, snapPointKey: string) => void;
  /** Close the editor */
  onClose: () => void;
  /** Pre-select a section when opening (mobile context-aware flow) */
  initialSectionId?: string;
  /**
   * Cross-section catalog of all moment images (base + variants) for the
   * library picker. Computed via `useAvailableMomentImageOptions` upstream.
   */
  availableMomentImageOptions: MomentImageOption[];
  /**
   * Create a new moment in the given section that wraps an existing library
   * image (storagePath/imageUrl). Used when the user picks an image from the
   * library for an empty snap zone.
   */
  addMomentFromImage: (
    sectionId: string,
    imageData: {
      storagePath: string;
      imageUrl: string;
      prompt: string;
      generatedAt: string;
      aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
    }
  ) => Promise<SectionMoment | null>;
}

export function ImagePositionEditor({
  visible,
  sections,
  illustrationData,
  selectedMoments,
  momentPlacements,
  emptySnapPoints,
  setMomentPlacement,
  clearMomentPlacement,
  addEmptySnapPoint,
  removeEmptySnapPoint,
  onClose,
  initialSectionId,
  availableMomentImageOptions,
  addMomentFromImage,
}: ImagePositionEditorProps) {
  const { t } = useTranslation();

  // Current section selection
  const [currentSectionId, setCurrentSectionId] = useState<string | null>(() =>
    initialSectionId ?? (sections.length > 0 ? sections[0].id : null)
  );

  // Sync when editor is opened with a different section context
  React.useEffect(() => {
    if (visible && initialSectionId) setCurrentSectionId(initialSectionId);
  }, [visible, initialSectionId]);

  // Dismissed suggestions (local state, not persisted)
  const [dismissedSuggestions, setDismissedSuggestions] = useState<Set<string>>(new Set());

  // Active drag state
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  // Centers the drag overlay on the pointer/touch point (overlay is 80×80px).
  const snapCenterToCursor: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
    if (draggingNodeRect && activatorEvent) {
      const activatorCoordinates = 'touches' in activatorEvent
        ? { x: (activatorEvent as TouchEvent).touches[0].clientX, y: (activatorEvent as TouchEvent).touches[0].clientY }
        : { x: (activatorEvent as MouseEvent).clientX, y: (activatorEvent as MouseEvent).clientY };

      const offsetX = activatorCoordinates.x - draggingNodeRect.left - draggingNodeRect.width / 2;
      const offsetY = activatorCoordinates.y - draggingNodeRect.top - draggingNodeRect.height / 2;

      return { ...transform, x: transform.x + offsetX, y: transform.y + offsetY };
    }
    return transform;
  };

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250,
        tolerance: 8,
      },
    }),
  );

  // Derive momentSnapMap from persisted placements (no more local state!)
  const momentSnapMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [momentId, placement] of Object.entries(momentPlacements)) {
      if (placement.snapPointKey) {
        map[momentId] = placement.snapPointKey;
      }
    }
    return map;
  }, [momentPlacements]);

  // Library picker state — when set, the picker is open and a chosen image
  // will be assigned to the slot identified by this snap key.
  const [pickerTarget, setPickerTarget] = useState<{
    snapPointKey: string;
    afterParagraphIndex: number;
  } | null>(null);
  const [isPickingImage, setIsPickingImage] = useState(false);

  // Get current section data
  const currentSection = useMemo(() => {
    if (!currentSectionId) return null;
    return sections.find((s) => s.id === currentSectionId) || null;
  }, [sections, currentSectionId]);

  // Get ALL moments for current section (not just selected ones)
  const allSectionMoments = useMemo(() => {
    if (!currentSectionId || !illustrationData?.sections) return [];
    const sectionData = illustrationData.sections[currentSectionId];
    if (!sectionData || !isSectionIllustration(sectionData)) return [];
    return sectionData.moments;
  }, [currentSectionId, illustrationData]);

  // Get moments for current section that have images (relaxed filter for debugging)
  const currentMoments = useMemo(() => {
    if (!currentSectionId) return [];
    // Show ALL moments with images, not just selected ones
    // This makes the editor more useful and easier to debug
    return allSectionMoments.filter((m) => m.image?.imageUrl);
  }, [currentSectionId, allSectionMoments]);

  // Get section content
  const sectionContent = useMemo(() => {
    if (!currentSection) return '';
    return getPrioritizedSectionContent(currentSection);
  }, [currentSection]);

  // AI-suggested positions
  const { suggestions, paragraphs } = useAiSuggestedPositions({
    sectionId: currentSectionId || '',
    sectionContent,
    moments: currentMoments,
  });

  // Get image state for the right column
  const getImageState = useCallback(
    (momentId: string): ImageState => {
      if (momentPlacements[momentId]) {
        return 'placed';
      }
      const hasSuggestion = suggestions.some((s) => s.momentId === momentId);
      if (hasSuggestion && !dismissedSuggestions.has(momentId)) {
        return 'suggested';
      }
      return 'unplaced';
    },
    [momentPlacements, suggestions, dismissedSuggestions]
  );

  // Handle drag start
  const handleDragStart = useCallback((event: DragStartEvent) => {
    const { active } = event;
    setActiveDragId(active.id as string);
  }, []);

  // Handle drag end
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      setActiveDragId(null);

      if (!over) return;

      const dragData = active.data.current as {
        type: string;
        momentId: string;
      } | undefined;
      const dropData = over.data.current as {
        type: string;
        afterParagraphIndex: number;
        snapZoneId?: string;
      } | undefined;

      if (dragData?.type === 'image' && dropData?.type === 'snap-zone' && currentSectionId) {
        const snapKey = dropData.snapZoneId ? extractSnapPointKey(dropData.snapZoneId) : null;
        setMomentPlacement(currentSectionId, dragData.momentId, dropData.afterParagraphIndex, snapKey || undefined);
      }
    },
    [setMomentPlacement, currentSectionId]
  );

  // Handle confirm suggestion
  const handleConfirmSuggestion = useCallback(
    (momentId: string, afterParagraphIndex: number) => {
      if (!currentSectionId) return;
      setMomentPlacement(currentSectionId, momentId, afterParagraphIndex);
    },
    [setMomentPlacement, currentSectionId]
  );

  // Handle dismiss suggestion
  const handleDismissSuggestion = useCallback((momentId: string) => {
    setDismissedSuggestions((prev) => new Set([...prev, momentId]));
  }, []);

  // Handle remove position
  const handleRemovePosition = useCallback(
    (momentId: string) => {
      clearMomentPlacement(momentId);
    },
    [clearMomentPlacement]
  );

  // Open the library picker for an empty snap zone
  const handlePickFromLibrary = useCallback(
    (snapPointKey: string, afterParagraphIndex: number) => {
      setPickerTarget({ snapPointKey, afterParagraphIndex });
    },
    []
  );

  // Handle the user's selection inside the library picker:
  // 1) clone the chosen image into a new moment in the current section,
  // 2) pin that moment to the snap zone that opened the picker.
  const handleLibrarySelect = useCallback(
    async (selection: ImageReferenceSelection) => {
      if (!currentSectionId || !pickerTarget) return;
      setIsPickingImage(true);
      try {
        const newMoment = await addMomentFromImage(currentSectionId, {
          storagePath: selection.storagePath,
          imageUrl: selection.imageUrl,
          prompt: selection.description || selection.name,
          generatedAt: new Date().toISOString(),
        });
        if (!newMoment) return;
        setMomentPlacement(
          currentSectionId,
          newMoment.id,
          pickerTarget.afterParagraphIndex,
          pickerTarget.snapPointKey
        );
        setPickerTarget(null);
      } finally {
        setIsPickingImage(false);
      }
    },
    [addMomentFromImage, setMomentPlacement, currentSectionId, pickerTarget]
  );

  // Keyboard shortcuts
  React.useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pickerTarget) {
          setPickerTarget(null);
        } else {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose, pickerTarget]);

  // Don't render if not visible
  if (!visible) {
    return null;
  }

  // SSR safety
  if (typeof document === 'undefined') {
    return null;
  }

  // Render Positions Tab content
  const renderPositionsTab = () => (
    <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
      {/* Left column: Text with snap zones (below image strip on mobile) */}
      <div className="flex-1 overflow-y-auto p-4 lg:p-6 bg-panel order-last lg:order-first">
        {currentSection && paragraphs.length > 0 ? (
          <SectionTextWithSnapZones
            sectionId={currentSectionId!}
            paragraphs={paragraphs}
            suggestions={suggestions}
            confirmedPlacements={momentPlacements}
            moments={currentMoments}
            dismissedSuggestions={dismissedSuggestions}
            onConfirmSuggestion={handleConfirmSuggestion}
            onDismissSuggestion={handleDismissSuggestion}
            onRemovePosition={handleRemovePosition}
            activeDragId={activeDragId}
            momentSnapMap={momentSnapMap}
            persistedEmptySnapPoints={emptySnapPoints[currentSectionId!] || []}
            onAddEmptySnapPoint={(key) => addEmptySnapPoint(currentSectionId!, key)}
            onRemoveEmptySnapPoint={(key) => removeEmptySnapPoint(currentSectionId!, key)}
            onPickFromLibrary={handlePickFromLibrary}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-text-muted">
            {t('export.imagePosition.noContent', 'No content available')}
          </div>
        )}
      </div>

      {/* Right column on desktop / Top strip on mobile: Available images */}
      <div className="flex-shrink-0 w-full lg:w-80 border-b lg:border-b-0 lg:border-l border-border bg-surface overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto order-first lg:order-last">
        <div className="hidden lg:block p-4 border-b border-border">
          <h3 className="font-medium text-text-primary text-sm">
            {t('export.imagePosition.availableImages', 'Available Images')}
          </h3>
          <p className="text-xs text-text-muted mt-1">
            {t('export.imagePosition.dragHint', 'Drag images to position them in the text')}
          </p>
        </div>

        <div className="p-3 lg:p-4 space-y-3">
          {/* Image grid: horizontal row on mobile, 2-col grid on desktop */}
          <div className="flex gap-3 lg:grid lg:grid-cols-2">
            {currentMoments.map((moment) => (
              <div key={moment.id} className="relative group">
                <DraggableImage
                  id={`draggable-${moment.id}`}
                  momentId={moment.id}
                  title={moment.title}
                  imageUrl={moment.image!.imageUrl}
                  state={getImageState(moment.id)}
                />
              </div>
            ))}

            {currentMoments.length === 0 && (
              <div className="col-span-2 text-center py-8 text-text-muted text-sm">
                {t('export.imagePosition.noImages', 'No images available for this section')}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('export.imagePosition.title', 'Image Editor')}
        className="fixed inset-0 bg-black/80 flex flex-col z-[9999] animate-in fade-in duration-200"
      >
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between px-4 lg:px-6 py-3 lg:py-4 gap-2 bg-panel border-b border-border shrink-0">
          {/* Row 1: Title + Close (Close visible on all viewports here) */}
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base lg:text-lg font-semibold text-text-primary">
              {t('export.imagePosition.title', 'Image Position Editor')}
            </h2>
            <RichTooltip content={t('export.imagePosition.close', 'Close (Esc)')} size="compact">
              <button
                onClick={onClose}
                className="p-2 text-text-primary hover:bg-red-600 hover:text-white rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </RichTooltip>
          </div>

          {/* Row 2 on mobile / center on desktop: Section selector (hidden on mobile — section comes from context) */}
          <div className="hidden lg:flex items-center gap-2">
            <label className="text-sm text-text-muted">
              {t('export.imagePosition.section', 'Section:')}
            </label>
            <div className="relative flex-1 lg:flex-none">
              <select
                value={currentSectionId || ''}
                onChange={(e) => setCurrentSectionId(e.target.value || null)}
                className="w-full lg:w-auto appearance-none bg-surface border border-border rounded-lg px-4 py-2 pr-10 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-violet-500"
              >
                {sections.map((section, index) => (
                  <option key={section.id} value={section.id}>
                    {index + 1}. {section.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Main content - Positions Tab */}
        {renderPositionsTab()}

        {/* Drag overlay (only for positions tab) */}
        <DragOverlay modifiers={[snapCenterToCursor]}>
          {activeDragId && (() => {
            const momentId = activeDragId.replace(/^(draggable-|placed-|suggested-)/, '');
            const moment = currentMoments.find((m) => m.id === momentId);
            if (!moment) return null;

            return (
              <div className="w-20 h-20 rounded-lg overflow-hidden shadow-2xl border-2 border-violet-500 opacity-80">
                <GDriveImage
                  src={moment.image!.imageUrl}
                  alt={moment.title}
                  className="w-full h-full object-cover"
                />
              </div>
            );
          })()}
        </DragOverlay>

        {/* Library image picker (cross-section, base + variants) */}
        {pickerTarget && (
          <ImagePickerModal
            isOpen={true}
            onClose={() => {
              if (!isPickingImage) setPickerTarget(null);
            }}
            sections={[
              {
                kind: 'moments',
                id: 'library',
                label: t('export.imagePosition.libraryTab', 'Library'),
                moments: availableMomentImageOptions,
              },
            ]}
            selectedImages={[]}
            maxImageSelections={1}
            onChangeImages={(imgs) => {
              if (imgs.length > 0) {
                handleLibrarySelect(imgs[0]);
              }
            }}
            title={t('export.imagePosition.pickFromLibrary', 'Choose Image from Library')}
          />
        )}
      </div>
    </DndContext>,
    document.body
  );
}
