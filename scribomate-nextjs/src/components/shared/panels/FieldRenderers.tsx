// src/components/shared/panels/FieldRenderers.tsx
'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Tag } from '@/components/design-system/Tag';
import type { EntityFieldConfig, Translatable, ObjectTranslationConfig } from '@/lib/config/entities/types';
import { logger } from '@/lib/logging';

/* ========== Helper Functions ========== */

/**
 * Extract value from object using dot-notation path
 */
export function getValueByPath(obj: any, path: string): any {
  if (!obj) return undefined;

  const parts = path.split('.');
  let value = obj;

  for (const part of parts) {
    if (value === undefined || value === null) return undefined;
    value = value[part];
  }

  return value;
}

/**
 * Get translated string from Translatable value
 */
function useT() {
  const { t } = useTranslation();

  return (value: Translatable | undefined): string => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    return t(value.i18nKey, value.default || value.i18nKey);
  };
}

/**
 * Translate nested object key with fallback
 */
function translateNestedObjectKey(
  t: ReturnType<typeof useTranslation>['t'],
  key: string,
  config?: ObjectTranslationConfig
): string | null {
  if (!config) {
    // Default: capitalize and space camelCase
    return key.replace(/([A-Z])/g, ' $1').trim();
  }

  const { keyPrefix, fallback = 'raw', warnOnMissing = false } = config;
  const i18nKey = keyPrefix ? `${keyPrefix}.${key}` : key;
  const translated = t(i18nKey) as string;

  // Check if translation exists (doesn't match the key itself)
  if (translated !== i18nKey) {
    return translated;
  }

  if (warnOnMissing) {
    logger.warn('Missing translation for nested key', { context: 'i18n', metadata: { i18nKey } });
  }

  switch (fallback) {
    case 'raw':
      return key;
    case 'capitalize':
      return key.replace(/([A-Z])/g, ' $1').trim();
    case 'hide':
      return null;
    default:
      return key;
  }
}

/**
 * Get color for variant
 */
function getVariantColor(variant?: string): string | undefined {
  const colors: Record<string, string> = {
    primary: 'var(--color-primary, #8B5CF6)',
    secondary: 'var(--color-secondary, #3B82F6)',
    tertiary: 'var(--color-tertiary, #6B7280)',
    success: 'var(--color-success, #10B981)',
    warning: 'var(--color-warning, #F59E0B)',
    danger: 'var(--color-danger, #EF4444)',
  };
  return variant ? colors[variant] : undefined;
}

/* ========== Renderer Props ========== */

interface FieldRendererProps {
  field: EntityFieldConfig;
  item: any;
  onUpdateField?: (fieldKey: string, newValue: any) => void;
}

/* ========== Text Field Renderer ========== */

export function TextFieldRenderer({ field, item }: FieldRendererProps) {
  const t = useT();
  const value = getValueByPath(item, field.key);

  // Runtime guard: Check if value is an object
  if (typeof value === 'object' && value !== null) {
    logger.error('Field contains an object but is being rendered as text', { context: 'TextFieldRenderer', metadata: { fieldKey: field.key } });
    return null;
  }

  if (!value || !value.toString().trim()) return null;

  const style = field.panel?.style || {};

  return (
    <div className="mb-2">
      <p className="text-sm font-semibold text-text-secondary mb-1">
        {t(field.label)}:
      </p>
      <p
        className="text-sm text-text-secondary"
        style={style.variant ? { color: getVariantColor(style.variant) } : undefined}
      >
        {value}
      </p>
    </div>
  );
}

/* ========== TextArea Field Renderer ========== */

export function TextAreaFieldRenderer({ field, item }: FieldRendererProps) {
  const t = useT();
  const value = getValueByPath(item, field.key);
  if (!value || !value.toString().trim()) return null;

  const style = field.panel?.style || {};

  return (
    <div className="mb-2">
      <p className="text-sm font-semibold text-text-secondary mb-1">
        {t(field.label)}:
      </p>
      <p
        className="text-sm text-text-secondary whitespace-pre-wrap"
        style={style.variant ? { color: getVariantColor(style.variant) } : undefined}
      >
        {value}
      </p>
    </div>
  );
}

/* ========== Tags Field Renderer ========== */

export function TagsFieldRenderer({ field, item }: FieldRendererProps) {
  const t = useT();
  const tags = getValueByPath(item, field.key);
  if (!tags || !Array.isArray(tags) || tags.length === 0) return null;

  const style = field.panel?.style || {};
  const showCount = style.showCount;
  const maxItems = style.maxItems || tags.length;

  const displayTags = tags.slice(0, maxItems);
  const hiddenCount = Math.max(0, tags.length - maxItems);

  // Use variant from field style, default to tertiary
  const variant = (style.variant as any) || 'tertiary';

  return (
    <div className="mb-2">
      <p className="text-sm font-semibold text-text-secondary mb-1">
        {t(field.label)}{showCount ? ` (${tags.length})` : ''}:
      </p>
      <div className="flex flex-wrap gap-2">
        {displayTags.map((tag: string, index: number) => (
          <Tag key={index} variant={variant} size="compact">
            {tag}
          </Tag>
        ))}
        {hiddenCount > 0 && (
          <Tag variant="tertiary" size="compact" className="bg-highlight">
            +{hiddenCount} more
          </Tag>
        )}
      </div>
    </div>
  );
}

/* ========== Object Field Renderer ========== */

export function ObjectFieldRenderer({ field, item }: FieldRendererProps) {
  const { t: rawT } = useTranslation();
  const tHelper = useT();
  const obj = getValueByPath(item, field.key);
  if (!obj || typeof obj !== 'object' || Object.keys(obj).length === 0) return null;

  // Get subFieldLabels from edit config (shared with edit mode)
  const subFieldLabels = field.edit?.objectEditor?.subFieldLabels || {};

  // Helper to get translated label for a sub-field key
  const getSubFieldLabel = (subKey: string): string | null => {
    // First check subFieldLabels from config
    const labelConfig = subFieldLabels[subKey];
    if (labelConfig) {
      return tHelper(labelConfig);
    }

    // Fallback to objectTranslation config or default behavior
    return translateNestedObjectKey(rawT, subKey, field.objectTranslation);
  };

  return (
    <div className="mb-2">
      <p className="text-sm font-semibold text-text-secondary mb-1">
        {tHelper(field.label)}:
      </p>
      <div className="ml-2">
        {Object.entries(obj).map(([key, val]) => {
          const translatedKey = getSubFieldLabel(key);

          // If translation returns null (hide fallback), skip this field
          if (translatedKey === null) return null;

          if (typeof val === 'string' && val.trim()) {
            return (
              <div key={key} className="mb-1">
                <span className="text-sm font-medium text-text-secondary">
                  {translatedKey}: <span className="text-text-secondary">{val}</span>
                </span>
              </div>
            );
          } else if (Array.isArray(val) && val.length > 0) {
            return (
              <div key={key} className="mb-1">
                <p className="text-sm font-medium text-text-secondary mb-1">
                  {translatedKey}:
                </p>
                <div className="flex flex-wrap gap-2">
                  {val.map((item: any, idx: number) => (
                    <Tag key={idx} variant="tertiary" size="compact">
                      {item}
                    </Tag>
                  ))}
                </div>
              </div>
            );
          }
          return null;
        })}
      </div>
    </div>
  );
}

/* ========== Number Field Renderer ========== */

export function NumberFieldRenderer({ field, item }: FieldRendererProps) {
  const t = useT();
  const value = getValueByPath(item, field.key);
  if (value === undefined || value === null || isNaN(Number(value))) return null;

  const numValue = Number(value);
  const isScore = field.key.includes('Score') || field.key.includes('score');

  const getScoreColor = (score: number) => {
    if (score >= 8) return 'text-green-600 dark:text-green-400';
    if (score >= 5) return 'text-yellow-600 dark:text-yellow-400';
    return 'text-red-600 dark:text-red-400';
  };

  return (
    <div className="mb-2">
      <p className="text-sm font-semibold text-text-secondary mb-1">
        {t(field.label)}:
      </p>
      {isScore ? (
        <span className={`text-lg font-bold ${getScoreColor(numValue)}`}>
          {numValue.toFixed(1)}
        </span>
      ) : (
        <span className="text-sm text-text-secondary">
          {numValue}
        </span>
      )}
    </div>
  );
}

/* ========== Main Field Renderer ========== */

/**
 * Main renderer that selects the appropriate renderer based on field type
 */
export function FieldRenderer(props: FieldRendererProps) {
  const { field } = props;

  switch (field.fieldType) {
    case 'text':
      return <TextFieldRenderer {...props} />;
    case 'textarea':
      return <TextAreaFieldRenderer {...props} />;
    case 'tags':
      return <TagsFieldRenderer {...props} />;
    case 'object':
      return <ObjectFieldRenderer {...props} />;
    case 'number':
      return <NumberFieldRenderer {...props} />;
    default:
      return <TextFieldRenderer {...props} />;
  }
}

export default FieldRenderer;
