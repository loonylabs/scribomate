// src/lib/config/entities/types.ts
/**
 * Entity Configuration Types for config-driven rendering
 * Ported from scribomate-frontend for Next.js compatibility
 */

import { ReactNode } from 'react';

/* ========== I18n Types ========== */

/**
 * Type for a translation key string
 */
export type I18nKey = string;

/**
 * Interface for a localizable string object that can be used in configs
 */
export interface LocalizableString {
  i18nKey: I18nKey;
  default?: string;
}

/**
 * Union type for elements that can be translated
 * Either a direct string (legacy) or a LocalizableString object (new i18n approach)
 */
export type Translatable = string | LocalizableString;

/* ========== Field Types ========== */

/**
 * Field type definition with broader scope
 */
export type FieldType = 'text' | 'textarea' | 'tags' | 'object' | 'select' | 'custom' | 'number';

/**
 * Field rendering style options
 */
export interface FieldStyle {
  variant?: 'primary' | 'secondary' | 'tertiary' | 'warning' | 'success' | 'danger';
  isCompact?: boolean;
  maxItems?: number;
  showCount?: boolean;
}

/**
 * Object editor configuration for edit mode
 */
export interface ObjectEditorConfig {
  allowAddKeys?: boolean;
  subFieldTypes?: Record<string, FieldType>;
  /** Labels for sub-fields (translatable) - if not provided, raw key is used */
  subFieldLabels?: Record<string, Translatable>;
}

/**
 * Object translation configuration for nested object keys
 */
export interface ObjectTranslationConfig {
  keyPrefix?: string;
  fallback?: 'raw' | 'capitalize' | 'hide';
  warnOnMissing?: boolean;
}

/**
 * Content viewer configuration for large text fields
 */
export interface ContentViewerConfig {
  enabled: boolean;
  fieldKey: string;
  readButtonIcon?: string;
  writeButtonIcon?: string;
  readButtonLabel?: Translatable;
  writeButtonLabel?: Translatable;
  aiRewriteEnabled?: boolean;
}

/* ========== Compression Types ========== */

export type CompressionLevel = 'low' | 'mid' | 'high';

export interface CompressionConfig {
  enabled: boolean;
  levels: CompressionLevel[];
  defaultLevel: CompressionLevel;
}

export interface CompressionData {
  level: CompressionLevel;
  compressed: string;
  createdAt: string;
  metrics?: {
    originalSize: number;
    compressedSize: number;
    reductionPercentage: number;
  };
}

/* ========== Entity Field Configuration ========== */

/**
 * Configuration for a single entity field
 * Controls how the field is displayed in different contexts
 */
export interface EntityFieldConfig {
  /** Property path in the entity */
  key: string;
  /** Display label for the field */
  label: Translatable;
  /** The basic data type of this field */
  fieldType: FieldType;

  /** Step view configuration */
  step?: {
    visible: boolean;
    order?: number;
    style?: FieldStyle;
    customRender?: (value: any, entity: any) => ReactNode;
  };

  /** Panel view configuration */
  panel?: {
    visible: boolean;
    order?: number;
    style?: FieldStyle;
    isMultiline?: boolean;
    customRender?: (value: any, entity: any) => ReactNode;
  };

  /** Edit mode configuration */
  edit?: {
    editable: boolean;
    order?: number;
    style?: FieldStyle;
    isMultiline?: boolean;
    options?: string[];
    placeholder?: Translatable;
    customEditor?: (value: any, onChange: (value: any) => void, entity: any) => ReactNode;
    validation?: (value: any) => string | null;
    objectEditor?: ObjectEditorConfig;
  };

  /** Content viewer configuration for large text fields */
  contentViewer?: ContentViewerConfig;

  /** Translation configuration for object-type fields */
  objectTranslation?: ObjectTranslationConfig;
}

/* ========== Entity Card Configuration ========== */

/**
 * Configuration for how entity cards are rendered in lists
 */
export interface EntityCardConfig<T> {
  renderTitle: (item: T) => string;
  renderDescription: (item: T) => string;
  renderFooter?: (item: T) => ReactNode;
  getIdentifier: (item: T) => string;
  style?: {
    variant?: 'primary' | 'secondary' | 'tertiary';
    highlight?: boolean;
  };
}

/* ========== Predefined Options ========== */

export type PredefinedOptionStatus = 'available' | 'disabled' | 'preview' | 'beta';

export interface PredefinedOption {
  id: string;
  title: Translatable;
  description: Translatable;
  icon?: string;
  status?: PredefinedOptionStatus;
  badge?: string;
  disabled?: boolean;
  additionalData?: Record<string, any>;
}

/* ========== Entity Step Configuration ========== */

/**
 * Configuration for entity step in the wizard UI
 */
export interface EntityStepConfig {
  inputTitle: Translatable;
  inputDescription: Translatable;
  selectionTitle: Translatable;
  selectionDescription: Translatable;
  inputPlaceholder?: Translatable;
  generateButtonText?: Translatable;
  nextButtonText?: Translatable;
  promptRequired?: boolean;
  hidePromptInput?: boolean;
  predefinedOptions?: PredefinedOption[];
  onPredefinedOptionSelected?: (option: PredefinedOption) => void;
  preservePreviousResults?: boolean;
  autoSelectFirstResult?: boolean;
}

/* ========== Entity Panel Configuration ========== */

/**
 * Configuration for entity panel in the summary view
 */
export interface EntityPanelConfig {
  /** Icon name (lucide-react icon name) */
  icon: string;
  /** Title for the panel */
  title: Translatable;
  /** Whether the panel can be collapsed */
  collapsible?: boolean;
  /** Whether the panel is collapsed by default */
  defaultCollapsed?: boolean;
  /** Whether multiple selection is allowed */
  allowMultiSelection?: boolean;
  /** Whether this entity is required for page creation */
  requiredForPageCreation?: boolean;
  /** Custom header renderer */
  customPanelHeader?: (item: any, isSelected: boolean, props: any) => ReactNode;
  /** Custom footer renderer */
  customPanelFooter?: (item: any) => ReactNode;
  /** Enable drag-and-drop reordering */
  sortable?: boolean;
  /** Style configuration */
  style?: {
    variant?: 'primary' | 'secondary' | 'tertiary';
    compact?: boolean;
  };
}

/* ========== Main Entity Configuration ========== */

/**
 * Complete configuration for an entity type
 * Controls rendering, API calls, and behavior across the app
 */
export interface EntityConfig<T extends Record<string, any> = Record<string, any>> {
  /** API endpoint for the entity type */
  endpoint: string;
  /** Key in the API response where the entity array is located */
  responseKey: string;
  /** Optional override for API response key */
  apiResponseKey?: string;
  /** Field configurations controlling how each field is rendered */
  fields: EntityFieldConfig[];
  /** Other entities this entity depends on for context */
  dependencies?: string[];
  /** Card configuration for list rendering */
  card: EntityCardConfig<T>;
  /** Step configuration for wizard UI */
  step: EntityStepConfig;
  /** Panel configuration for summary view */
  panel: EntityPanelConfig;
  /** Default sorting configuration */
  defaultSort?: {
    field: keyof T | string;
    order: 'asc' | 'desc';
  };
  /** Compression configuration */
  compression?: CompressionConfig;
}

/* ========== Entity Registry ========== */

/**
 * Type for the complete entity registry
 */
export type EntityRegistry = Record<string, EntityConfig<any>>;

/* ========== Helper Functions ========== */

/**
 * Type guard to check if a value is a LocalizableString
 */
export const isLocalizableString = (value: Translatable): value is LocalizableString => {
  return typeof value === 'object' && value !== null && 'i18nKey' in value;
};

/**
 * Get display text from a Translatable value
 * Returns the i18nKey if LocalizableString, or the string directly
 */
export const getTranslatableKey = (value: Translatable): string => {
  if (isLocalizableString(value)) {
    return value.i18nKey;
  }
  return value;
};

/**
 * Get default/fallback text from a Translatable value
 */
export const getTranslatableDefault = (value: Translatable): string | undefined => {
  if (isLocalizableString(value)) {
    return value.default;
  }
  return value;
};
