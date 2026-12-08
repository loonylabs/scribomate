/**
 * VisualizationContent - Wizard tab content for UnifiedSidepanel
 *
 * Shows entity panels for genre, setting, audience, plot, narrative, characters, sections.
 * Extracted from BookSummaryPanel for use with UnifiedSidepanel.
 */

'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, BookOpen, ArrowRightCircle } from 'lucide-react';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useWorld } from '@/lib/contexts/WorldContext';
import { useSection } from '@/lib/contexts/SectionContext';
import { StepIndicator, GenericEntityPanel } from '@/components/shared/panels';
import { getEntityConfig } from '@/lib/config/entities';
import { PANEL_ORDER, singularKeyMap, MULTI_STEPS, isMultiStep } from '@/lib/config/entities/summary.config';
import type { BookCreatorStep, ScribomateBookData, Character, Section } from '@/types/ScribomateBookData';
import type { SeriesData } from '@/types/series.types';
import { entityToCharacter, bookSectionToSection, characterToEntityData } from '@/types/ScribomateBookData';
import type { Translatable } from '@/lib/config/entities/types';

/* ========== Helper: Get Missing Requirements ========== */

/**
 * Returns array of missing required entity types for page creation
 * Now uses database-backed characters and sections.
 * For series-level fields (bookType), checks seriesData first with book fallback.
 */
function getMissingRequirementsForPageCreation(
  data: ScribomateBookData,
  characters: Character[],
  sections: Section[],
  seriesData?: SeriesData | null
): BookCreatorStep[] {
  const missing: BookCreatorStep[] = [];

  for (const step of PANEL_ORDER) {
    const panelConfig = getEntityConfig(step).panel;
    if (!panelConfig.requiredForPageCreation) continue;

    // For character and section, use database-backed data
    if (step === 'character') {
      if (characters.length === 0) {
        missing.push(step);
      }
      continue;
    }
    if (step === 'section') {
      if (sections.length === 0) {
        missing.push(step);
      }
      continue;
    }

    // For bookType: series-level has priority (episode consistency)
    if (step === 'bookType') {
      const bookTypeValue = seriesData?.bookType ?? (data.book as any).bookType;
      if (!bookTypeValue) {
        missing.push(step);
      }
      continue;
    }

    // For other steps, use JSONB book data
    const key = singularKeyMap[step];
    const value = (data.book as any)[key];

    if (!value) {
      missing.push(step);
    }
  }

  return missing;
}

/* ========== Helper: useT hook ========== */

function useT() {
  const { t } = useTranslation();
  return (value: Translatable | undefined): string => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    // Use react-i18next's correct defaultValue syntax
    return t(value.i18nKey, { defaultValue: value.default || value.i18nKey });
  };
}

/* ========== Props Interface ========== */

export interface VisualizationContentProps {
  currentStep: BookCreatorStep;
  onJumpToStep?: (step: BookCreatorStep) => void;
  onNavigateToPageCreation?: () => void;

  /**
   * Auto-fold integration: Which step panel should be expanded.
   * When set, this step's panel will be expanded and all others collapsed.
   * For multi-select steps (character, section), all items within are also expanded.
   */
  expandedStep?: BookCreatorStep | null;

  /**
   * Callback when a step panel header is manually toggled.
   * Use this to sync external auto-fold state.
   */
  onToggleStep?: (step: BookCreatorStep) => void;

  /** Series data for locked steps (episode 2+). Used to display entity data read-only. */
  seriesData?: SeriesData | null;

  /** Check if a step is locked (series DNA already populated). */
  isStepLocked?: (step: BookCreatorStep) => boolean;
}

/* ========== Component ========== */

export function VisualizationContent({
  currentStep,
  onJumpToStep,
  onNavigateToPageCreation,
  expandedStep,
  onToggleStep,
  seriesData,
  isStepLocked,
}: VisualizationContentProps) {
  const tHelper = useT();
  const { t } = useTranslation();
  const { data, updateData } = useScribomateBookStorage();

  // Get characters and worldLore from WorldContext (database-backed)
  const { getEntitiesByType, entities, updateEntity, deleteEntity, worldLore } = useWorld();
  const characters = useMemo<Character[]>(() => {
    const characterEntities = getEntitiesByType('character');
    return characterEntities.map(entityToCharacter);
  }, [getEntitiesByType]);

  // Get sections from SectionContext (database-backed)
  const { sections: dbSections, updateSection, deleteSection, reorderSections, currentBookId } = useSection();
  const sections = useMemo<Section[]>(() => {
    return dbSections.map(bookSectionToSection);
  }, [dbSections]);

  // Check if external auto-fold control is active
  const isExternallyControlled = expandedStep !== undefined;

  // Expanded sections state (for multi-item panels - collection level)
  // Used as fallback when no external control
  const [expandedSectionsInternal, setExpandedSectionsInternal] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    MULTI_STEPS.forEach((step) => {
      initial[step] = true; // Expanded by default
    });
    return initial;
  });

  const toggleSection = (step: string) => {
    // If externally controlled, notify parent
    if (isExternallyControlled && onToggleStep) {
      onToggleStep(step as BookCreatorStep);
      return;
    }
    // Otherwise use internal state
    setExpandedSectionsInternal((prev) => ({
      ...prev,
      [step]: !prev[step],
    }));
  };

  // Compute effective expandedSections based on external or internal control
  const expandedSections = useMemo(() => {
    if (isExternallyControlled) {
      // External control: only the expandedStep is expanded
      const result: Record<string, boolean> = {};
      MULTI_STEPS.forEach((step) => {
        result[step] = step === expandedStep;
      });
      return result;
    }
    return expandedSectionsInternal;
  }, [isExternallyControlled, expandedStep, expandedSectionsInternal]);

  // Auto-fold state: Track which individual item is expanded per category
  // When externally controlled and multi-select step is expanded, ALL items are expanded
  // null means all items are collapsed, string ID means that item is expanded, 'all' means all expanded
  const [expandedItemIdInternal, setExpandedItemIdInternal] = useState<Record<string, string | null>>(() => {
    const initial: Record<string, string | null> = {};
    MULTI_STEPS.forEach((step) => {
      initial[step] = null; // All collapsed by default
    });
    return initial;
  });

  // Compute effective expandedItemId based on external or internal control
  // For multi-select steps: When externally expanded, ALL items are expanded
  const getIsItemExpanded = useCallback((step: string, itemId: string): boolean => {
    if (isExternallyControlled) {
      // If this multi-select step is the expandedStep, ALL items are expanded
      return step === expandedStep;
    }
    // Internal control: only the specific item is expanded
    return expandedItemIdInternal[step] === itemId;
  }, [isExternallyControlled, expandedStep, expandedItemIdInternal]);

  // Auto-fold toggle handler: When an item is expanded, collapse all others
  const handleItemToggle = useCallback((step: string, itemId: string) => {
    // If externally controlled, we don't toggle individual items
    // (all items in the step are expanded together)
    if (isExternallyControlled) {
      return;
    }
    setExpandedItemIdInternal((prev) => {
      const currentExpanded = prev[step];
      // If clicking the currently expanded item, collapse it
      // If clicking a different item, expand it (and implicitly collapse others)
      return {
        ...prev,
        [step]: currentExpanded === itemId ? null : itemId,
      };
    });
  }, [isExternallyControlled]);

  // Get data value for a step
  // Characters, sections, and worldLore come from database contexts.
  // Locked series steps fall back to seriesData when book data is empty.
  const getDataValue = useCallback(
    (step: BookCreatorStep) => {
      if (step === 'character') {
        return characters;
      }
      if (step === 'section') {
        return sections;
      }
      // WorldLore is stored in cnt_worlds.world_data, accessed via WorldContext
      if (step === 'worldLore') {
        return worldLore;
      }
      const key = singularKeyMap[step];
      const bookValue = (data.book as any)[key];
      // For locked steps, fall back to series data if book data is empty
      if (!bookValue && seriesData && isStepLocked?.(step)) {
        return seriesData[step as keyof SeriesData] ?? null;
      }
      return bookValue;
    },
    [data.book, characters, sections, worldLore, seriesData, isStepLocked]
  );

  // Check if a step has data
  const hasData = useCallback(
    (step: BookCreatorStep): boolean => {
      const dataValue = getDataValue(step);
      if (isMultiStep(step)) {
        return Array.isArray(dataValue) && dataValue.length > 0;
      }
      return !!dataValue;
    },
    [getDataValue]
  );

  // Create update function for a step
  // For characters/sections: Use database context updates
  // For other entities: Use JSONB book_data updates
  const createUpdateFn = useCallback(
    (step: BookCreatorStep) => {
      return async (updatedItem: any) => {
        const key = singularKeyMap[step];

        // Character updates go to WorldContext (cnt_entities table)
        if (step === 'character') {
          const entityId = updatedItem._id || updatedItem.id;
          if (entityId) {
            // Convert Character back to Entity data format
            const entityData = characterToEntityData(updatedItem);
            await updateEntity(entityId, {
              name: updatedItem.name,
              data: entityData,
            });
          }
          return;
        }

        // Section updates go to SectionContext (cnt_book_sections table)
        if (step === 'section') {
          const sectionId = updatedItem._id || updatedItem.id;
          if (sectionId) {
            await updateSection(sectionId, {
              name: updatedItem.name,
              description: updatedItem.description,
            });
          }
          return;
        }

        // For single entities (genre, setting, etc.): Update JSONB book_data
        await updateData((prev) => ({
          ...prev,
          book: {
            ...prev.book,
            [key]: updatedItem,
          },
        }));
      };
    },
    [updateData, updateEntity, updateSection]
  );

  // Create remove function for a step
  // For characters/sections: Use database context deletes
  const createRemoveFn = useCallback(
    (step: BookCreatorStep, item: any) => {
      if (!isMultiStep(step)) return undefined;

      return async () => {
        const itemId = item._id || item.id;
        if (!itemId) return;

        // Character deletion goes to WorldContext (cnt_entities table)
        if (step === 'character') {
          await deleteEntity(itemId);
          return;
        }

        // Section deletion goes to SectionContext (cnt_book_sections table)
        if (step === 'section') {
          await deleteSection(itemId);
          return;
        }

        // Fallback for other multi-step entities (shouldn't happen currently)
        const key = singularKeyMap[step];
        await updateData((prev) => {
          const collection = (prev.book as any)[key] || [];
          const filtered = collection.filter(
            (i: any) => (i._id || i.id) !== itemId
          );
          return {
            ...prev,
            book: {
              ...prev.book,
              [key]: filtered,
            },
          };
        });
      };
    },
    [updateData, deleteEntity, deleteSection]
  );

  // Create reorder function for a step
  // For sections: Use database context reorder
  // For characters: Reordering is not supported (no order in cnt_entities)
  const createReorderFn = useCallback(
    (step: BookCreatorStep) => {
      if (!isMultiStep(step)) return undefined;

      // Characters don't have a defined order in the database
      if (step === 'character') {
        // Return undefined - no reordering for characters
        return undefined;
      }

      // Section reordering goes to SectionContext (cnt_book_sections table)
      if (step === 'section') {
        return async (reorderedItems: any[]) => {
          if (!currentBookId) return;
          const sectionIds = reorderedItems.map((item: any) => item._id || item.id);
          await reorderSections(currentBookId, sectionIds);
        };
      }

      // Fallback for other multi-step entities (shouldn't happen currently)
      return async (reorderedItems: any[]) => {
        const key = singularKeyMap[step];
        await updateData((prev) => ({
          ...prev,
          book: {
            ...prev.book,
            [key]: reorderedItems,
          },
        }));
      };
    },
    [updateData, reorderSections, currentBookId]
  );

  // Calculate missing requirements for page creation
  // Includes seriesData for series-level fields like bookType
  const missingRequirements = useMemo(
    () => getMissingRequirementsForPageCreation(data, characters, sections, seriesData),
    [data, characters, sections, seriesData]
  );

  // Check if page can be created (has all required entities)
  const canCreatePage = useMemo(() => {
    return missingRequirements.length === 0;
  }, [missingRequirements]);

  // Expanded state for single panels (collapsible)
  // Used as fallback when no external control
  const [expandedPanelsInternal, setExpandedPanelsInternal] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    PANEL_ORDER.forEach((step) => {
      initial[step] = false; // All collapsed by default
    });
    return initial;
  });

  const togglePanel = (step: string) => {
    // If externally controlled, notify parent
    if (isExternallyControlled && onToggleStep) {
      onToggleStep(step as BookCreatorStep);
      return;
    }
    // Otherwise use internal state
    setExpandedPanelsInternal((prev) => ({
      ...prev,
      [step]: !prev[step],
    }));
  };

  // Compute effective expandedPanels based on external or internal control
  const expandedPanels = useMemo(() => {
    if (isExternallyControlled) {
      // External control: only the expandedStep is expanded
      const result: Record<string, boolean> = {};
      PANEL_ORDER.forEach((step) => {
        result[step] = step === expandedStep;
      });
      return result;
    }
    return expandedPanelsInternal;
  }, [isExternallyControlled, expandedStep, expandedPanelsInternal]);

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-2">
      {PANEL_ORDER.map((step, index) => {
        const cfg = getEntityConfig(step);
        const isMulti = isMultiStep(step);
        const isCurrent = currentStep === step;
        const dataValue = getDataValue(step);
        const stepHasData = hasData(step);
        const stepNumber = index + 1;
        const isExpanded = isMulti ? expandedSections[step] : expandedPanels[step];

        /* Multi-Select Section (Characters, Sections) */
        if (isMulti) {
          const collection = Array.isArray(dataValue) ? dataValue : [];

          return (
            <div key={step} className="group">
              {/* Section Header with StepIndicator */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  toggleSection(step);
                  if (onJumpToStep && !isCurrent) onJumpToStep(step);
                }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { toggleSection(step); if (onJumpToStep && !isCurrent) onJumpToStep(step); } }}
                className="w-full flex items-center gap-4 py-3 px-2 hover:bg-highlight rounded-2xl transition-all duration-300 cursor-pointer"
              >
                <StepIndicator
                  stepNumber={stepNumber}
                  isComplete={stepHasData}
                  isActive={isCurrent}
                />
                <span className="font-serif text-sm font-bold text-text-primary flex-1 text-left tracking-tight">
                  {tHelper(cfg.panel.title)}
                  {collection.length > 0 && (
                    <span className="ml-2 font-normal font-sans text-text-muted">
                      ({collection.length})
                    </span>
                  )}
                </span>

                {/* Jump button - shows on hover if not current step */}
                {!isCurrent && onJumpToStep && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onJumpToStep(step);
                    }}
                    className="w-8 h-8 border border-border bg-highlight text-text-muted hover:text-violet-500 hover:border-violet-500/30 rounded-full flex items-center justify-center transition-all opacity-0 group-hover:opacity-100 shadow-sm"
                  >
                    <ArrowRightCircle className="w-4 h-4" />
                  </button>
                )}

                <ChevronDown
                  className={`w-4 h-4 text-text-muted transition-transform duration-300 ${
                    isExpanded ? 'rotate-180' : ''
                  }`}
                />
              </div>

              {/* Expanded: List of GenericEntityPanels for each item */}
              {isExpanded && collection.length > 0 && (
                <div
                  className="mt-1 space-y-2 border-l border-border/40 pl-4"
                  style={{
                    marginLeft: '1.25rem'
                  }}
                >
                  {collection.map((item: any, idx: number) => {
                    const itemId = item._id || item.id || `${step}-${idx}`;
                    const isItemExpanded = getIsItemExpanded(step, itemId);

                    // Characters are read-only in Book Creator (edit in World Editor)
                    // They belong to the world and affect all books/episodes
                    const isCharacterReadOnly = step === 'character';

                    return (
                      <GenericEntityPanel
                        key={itemId}
                        entityType={step}
                        item={item}
                        allItems={collection}
                        isCurrentStep={isCurrent}
                        hasData={true}
                        title={cfg.card.renderTitle(item)}
                        // No jump button for multi-select items
                        onUpdateItem={isCharacterReadOnly ? undefined : createUpdateFn(step)}
                        onRemoveItem={isCharacterReadOnly ? undefined : createRemoveFn(step, item)}
                        onReorderItems={createReorderFn(step)}
                        isCollapsedExternal={!isItemExpanded}
                        onToggleCollapseExternal={() => handleItemToggle(step, itemId)}
                        readOnly={isCharacterReadOnly}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          );
        }

        /* Single Panel (Genre, Setting, etc.) - GenericEntityPanel directly */
        const locked = isStepLocked?.(step) ?? false;
        return (
          <GenericEntityPanel
            key={step}
            entityType={step}
            item={dataValue}
            isCurrentStep={isCurrent}
            hasData={stepHasData}
            stepNumber={stepNumber}
            onJumpToStep={() => onJumpToStep?.(step)}
            canJumpToStep={!isCurrent && !!onJumpToStep}
            onUpdateItem={locked ? undefined : createUpdateFn(step)}
            readOnly={locked}
            isCollapsedExternal={!expandedPanels[step]}
            onToggleCollapseExternal={() => togglePanel(step)}
          />
        );
      })}

      {/* Page Creation Button */}
      <div className="mt-8 pt-6 border-t border-border/40">
        <button
          type="button"
          onClick={onNavigateToPageCreation}
          disabled={!canCreatePage}
          className={`
            w-full flex items-center justify-center gap-3 px-8 py-4 rounded-2xl
            font-bold text-xs tracking-widest uppercase text-white shadow-xl
            bg-violet-600 transition-all duration-500
            ${
              !canCreatePage
                ? 'opacity-40 cursor-not-allowed bg-text-muted'
                : 'hover:bg-violet-700 hover:shadow-violet-500/20 hover:scale-[1.02]'
            }
          `}
        >
          <BookOpen className="w-4 h-4" strokeWidth={2.5} />
          <span>{t('bookSummary.createPage', 'Synthesize Manuscript')}</span>
        </button>

        {/* Helper text when button is disabled */}
        {!canCreatePage && missingRequirements.length > 0 && (
          <p className="mt-4 text-[10px] font-bold tracking-widest text-center text-text-muted uppercase italic opacity-60">
            {t('bookSummary.completeSteps', 'Fulfill all creative requirements to proceed')}
          </p>
        )}
      </div>
    </div>
  );
}

export default VisualizationContent;
