// src/lib/config/entities/index.ts
/**
 * Entity Configuration Registry
 * Central hub for all entity configurations in the BookCreator system
 */

import type { EntityConfig, EntityRegistry } from './types';

// Import entity configurations
import { bookTypeConfig } from './bookType.config';
import { genreConfig } from './genre.config';
import { worldLoreConfig } from './worldLore.config';
import { settingConfig } from './setting.config';
import { audienceConfig } from './audience.config';
import { plotConfig } from './plot.config';
import { narrativeConfig } from './narrative.config';
import { styleConfig } from './style.config';
import { characterConfig } from './character.config';
import { sectionConfig } from './section.config';

// SectionCreator entity configurations
import { beatConfig } from './beat.config';
import { draftConfig } from './draft.config';
import { critiqueCategoryConfig } from './critiqueCategory.config';

/* ========== Central Registry ========== */

/**
 * ENTITY_REGISTRY - Central lookup for all entity configurations
 * Used by GenericEntityPanel, FieldRenderers, and other shared components
 */
export const ENTITY_REGISTRY: EntityRegistry = {
  // BookCreator entities
  bookType: bookTypeConfig,
  genre: genreConfig,
  worldLore: worldLoreConfig,
  setting: settingConfig,
  audience: audienceConfig,
  plot: plotConfig,
  narrative: narrativeConfig,
  style: styleConfig,
  character: characterConfig,
  section: sectionConfig,
  // SectionCreator entities
  beat: beatConfig,
  draft: draftConfig,
  critiqueCategory: critiqueCategoryConfig,
  critique: critiqueCategoryConfig, // Alias for backward compatibility
};

/* ========== BookCreator Entity Types ========== */

/**
 * Valid entity type keys for BookCreator
 */
export type BookCreatorEntityType = keyof typeof ENTITY_REGISTRY;

/**
 * All BookCreator entity types in wizard order
 * WorldLore comes after genre to establish world rules before setting.
 * Plot is positioned after character to support character-driven narratives.
 */
export const BOOK_CREATOR_ENTITY_ORDER: BookCreatorEntityType[] = [
  'genre',
  'worldLore',   // Added: World rules before setting
  'setting',
  'audience',
  'narrative',
  'style',
  'character',
  'plot',        // Moved after character
  'section',
];

/* ========== Helper Functions ========== */

/**
 * Check if an entity type is registered
 */
export const isEntityRegistered = (entityType: string): entityType is BookCreatorEntityType => {
  return entityType in ENTITY_REGISTRY;
};

/**
 * Get entity configuration by type
 * Throws if entity type is not registered
 */
export const getEntityConfig = <T extends Record<string, any> = Record<string, any>>(
  entityType: string
): EntityConfig<T> => {
  if (!isEntityRegistered(entityType)) {
    throw new Error(`Unknown entity type: ${entityType}`);
  }
  return ENTITY_REGISTRY[entityType] as EntityConfig<T>;
};

/**
 * Get all registered entity types
 */
export const getAllEntityTypes = (): string[] => {
  return Object.keys(ENTITY_REGISTRY);
};

/**
 * Get response key for an entity type
 */
export const getResponseKey = (entityType: string): string => {
  return getEntityConfig(entityType).responseKey;
};

/**
 * Get entity step configuration
 */
export const getStepConfig = (entityType: string) => {
  return getEntityConfig(entityType).step;
};

/**
 * Get entity card configuration
 */
export const getCardConfig = (entityType: string) => {
  return getEntityConfig(entityType).card;
};

/**
 * Get entity panel configuration
 */
export const getPanelConfig = (entityType: string) => {
  return getEntityConfig(entityType).panel;
};

/**
 * Get entity fields configuration
 */
export const getEntityFields = (entityType: string) => {
  return getEntityConfig(entityType).fields;
};

/**
 * Get visible fields for a specific context (panel, step, edit)
 */
export const getVisibleFields = (
  entityType: string,
  context: 'panel' | 'step' | 'edit'
) => {
  const fields = getEntityFields(entityType);
  return fields
    .filter((field) => {
      if (context === 'edit') {
        return field.edit?.editable;
      }
      if (context === 'panel') {
        return field.panel?.visible;
      }
      if (context === 'step') {
        return field.step?.visible;
      }
      return false;
    })
    .sort((a, b) => {
      const getOrder = (f: typeof fields[0]) => {
        if (context === 'edit') return f.edit?.order ?? 999;
        if (context === 'panel') return f.panel?.order ?? 999;
        if (context === 'step') return f.step?.order ?? 999;
        return 999;
      };
      return getOrder(a) - getOrder(b);
    });
};

/**
 * Get entity dependencies
 */
export const getEntityDependencies = (entityType: string): string[] => {
  return getEntityConfig(entityType).dependencies || [];
};

/**
 * Get compression configuration for an entity
 */
export const getCompressionConfig = (entityType: string) => {
  if (!isEntityRegistered(entityType)) {
    return undefined;
  }
  return getEntityConfig(entityType).compression;
};

/**
 * Check if an entity has compression enabled
 */
export const hasCompressionEnabled = (entityType: string): boolean => {
  const config = getCompressionConfig(entityType);
  return config?.enabled === true;
};

/**
 * Get content viewer enabled fields for an entity
 */
export const getContentViewerFields = (entityType: string) => {
  const config = getEntityConfig(entityType);
  return config.fields.filter((field) => field.contentViewer?.enabled);
};

/**
 * Check if an entity has content viewer capability
 */
export const hasContentViewer = (entityType: string): boolean => {
  return getContentViewerFields(entityType).length > 0;
};

/**
 * Get content viewer config for a specific field
 */
export const getFieldContentViewer = (entityType: string, fieldKey: string) => {
  if (!isEntityRegistered(entityType)) {
    return undefined;
  }
  const config = getEntityConfig(entityType);
  const field = config.fields.find((f) => f.key === fieldKey);
  return field?.contentViewer;
};

/**
 * Capitalize first letter of a string
 */
export const capitalizeFirst = (str: string): string => {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
};

/* ========== Re-exports ========== */

// Export all types
export * from './types';

// Export individual configs for direct access
export {
  bookTypeConfig,
  genreConfig,
  worldLoreConfig,
  settingConfig,
  audienceConfig,
  plotConfig,
  narrativeConfig,
  styleConfig,
  characterConfig,
  sectionConfig,
  // SectionCreator configs
  beatConfig,
  draftConfig,
  critiqueCategoryConfig,
};
