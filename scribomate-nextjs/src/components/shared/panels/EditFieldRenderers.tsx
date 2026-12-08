// src/components/shared/panels/EditFieldRenderers.tsx
'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { getValueByPath } from './FieldRenderers';
import { Tag, Button } from '@/components/design-system';
import type { EntityFieldConfig, FieldType, Translatable } from '@/lib/config/entities/types';

/* ========== Helper: useT hook ========== */

function useT() {
  const { t } = useTranslation();
  return (value: Translatable | undefined): string => {
    if (!value) return '';
    if (typeof value === 'string') return value;
    return t(value.i18nKey, value.default || value.i18nKey);
  };
}

/* ========== Shared Props ========== */

interface EditFieldRendererProps {
  field: EntityFieldConfig;
  item: any;
  onChangeField: (fieldKey: string, value: any) => void;
}

/* ========== Text Input Renderer ========== */

export function TextEditFieldRenderer({ field, item, onChangeField }: EditFieldRendererProps) {
  const t = useT();
  const value = getValueByPath(item, field.key) ?? '';

  return (
    <div className="mb-3">
      <label className="block text-xs font-medium text-text-muted mb-1">
        {t(field.label)}:
      </label>
      <input
        type="text"
        className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-violet-500 placeholder:text-text-muted"
        value={value.toString()}
        onChange={(e) => onChangeField(field.key, e.target.value)}
        placeholder={field.edit?.placeholder ? t(field.edit.placeholder) : t(field.label)}
      />
    </div>
  );
}

/* ========== TextArea Renderer ========== */

export function TextAreaEditFieldRenderer({ field, item, onChangeField }: EditFieldRendererProps) {
  const t = useT();
  const value = getValueByPath(item, field.key) ?? '';

  return (
    <div className="mb-3">
      <label className="block text-xs font-medium text-text-muted mb-1">
        {t(field.label)}:
      </label>
      <textarea
        className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-violet-500 resize-y placeholder:text-text-muted"
        value={value.toString()}
        onChange={(e) => onChangeField(field.key, e.target.value)}
        placeholder={field.edit?.placeholder ? t(field.edit.placeholder) : t(field.label)}
        rows={4}
      />
    </div>
  );
}

/* ========== Tags Editor ========== */

interface TagEditorProps {
  tags: string[];
  onAddTag: (tag: string) => void;
  onRemoveTag: (index: number) => void;
  placeholder?: string;
  variant?: string;
}

function TagEditor({ tags, onAddTag, onRemoveTag, placeholder, variant = 'secondary' }: TagEditorProps) {
  const [inputValue, setInputValue] = useState('');

  const handleAdd = () => {
    if (inputValue.trim()) {
      onAddTag(inputValue.trim());
      setInputValue('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAdd();
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {tags.map((tag, idx) => (
          <Tag key={idx} variant={variant as any} size="compact" onRemove={() => onRemoveTag(idx)}>
            {tag}
          </Tag>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          className="flex-1 px-3 py-2 text-sm border border-border rounded-lg bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-violet-500 placeholder:text-text-muted"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
        />
        <Button variant="primary" size="icon" onClick={handleAdd} disabled={!inputValue.trim()}>
          <Plus className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}

export function TagsEditFieldRenderer({ field, item, onChangeField }: EditFieldRendererProps) {
  const t = useT();
  const { t: rawT } = useTranslation();
  const currentTags: string[] = getValueByPath(item, field.key) || [];
  const variant = field.edit?.style?.variant || 'secondary';

  const handleAddTag = (tag: string) => {
    onChangeField(field.key, [...currentTags, tag]);
  };

  const handleRemoveTag = (idx: number) => {
    onChangeField(
      field.key,
      currentTags.filter((_, i) => i !== idx)
    );
  };

  return (
    <div className="mb-3">
      <label className="block text-xs font-medium text-text-muted mb-1">
        {t(field.label)}:
      </label>
      <TagEditor
        tags={currentTags}
        onAddTag={handleAddTag}
        onRemoveTag={handleRemoveTag}
        placeholder={
          field.edit?.placeholder
            ? t(field.edit.placeholder)
            : `${rawT('common.new', { defaultValue: 'New' })} ${t(field.label)}`
        }
        variant={variant}
      />
    </div>
  );
}

/* ========== Select Renderer ========== */

export function SelectEditFieldRenderer({ field, item, onChangeField }: EditFieldRendererProps) {
  const t = useT();
  const value = getValueByPath(item, field.key) ?? '';
  const options = field.edit?.options || [];

  return (
    <div className="mb-3">
      <label className="block text-xs font-medium text-text-muted mb-1">
        {t(field.label)}:
      </label>
      <select
        className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-violet-500"
        value={value.toString()}
        onChange={(e) => onChangeField(field.key, e.target.value)}
      >
        <option value="">
          {field.edit?.placeholder ? t(field.edit.placeholder) : t(field.label)}
        </option>
        {options.map((opt, idx) => (
          <option key={idx} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}

/* ========== Object Editor Renderer ========== */

export function ObjectEditFieldRenderer({ field, item, onChangeField }: EditFieldRendererProps) {
  const t = useT();
  const { t: rawT } = useTranslation();
  const obj: Record<string, any> = getValueByPath(item, field.key) || {};
  const allowAddKeys = field.edit?.objectEditor?.allowAddKeys !== false;
  const subFieldTypes: Record<string, FieldType> = field.edit?.objectEditor?.subFieldTypes || {};
  const subFieldLabels = field.edit?.objectEditor?.subFieldLabels || {};

  const [newKeyName, setNewKeyName] = useState('');

  // Helper to get translated label for a sub-field key
  const getSubFieldLabel = (subKey: string): string => {
    const labelConfig = subFieldLabels[subKey];
    if (labelConfig) {
      return t(labelConfig);
    }
    // Fallback: capitalize and split camelCase (e.g., "sensoryDetails" -> "Sensory Details")
    return subKey.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase());
  };

  const handleSubFieldChange = (subKey: string, value: any) => {
    onChangeField(field.key, { ...obj, [subKey]: value });
  };

  const addNewKey = () => {
    if (!newKeyName.trim() || obj[newKeyName] !== undefined) return;
    onChangeField(field.key, { ...obj, [newKeyName]: '' });
    setNewKeyName('');
  };

  return (
    <div className="mb-3">
      <label className="block text-xs font-medium text-text-muted mb-1">
        {t(field.label)}:
      </label>
      <div className="space-y-2 p-3 bg-transparent rounded-lg border border-border">
        {Object.keys(obj).map((subKey) => {
          const subType = subFieldTypes[subKey] ?? 'text';
          const value = obj[subKey];

          return (
            <div key={subKey} className="flex items-start gap-2">
              <label className="text-xs font-medium text-text-muted min-w-[100px] pt-2">
                {getSubFieldLabel(subKey)}:
              </label>
              {subType === 'textarea' ? (
                <textarea
                  className="flex-1 px-2 py-1 text-sm border border-border rounded-lg bg-surface text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500 resize-y"
                  value={value?.toString() || ''}
                  onChange={(e) => handleSubFieldChange(subKey, e.target.value)}
                  rows={2}
                />
              ) : (
                <input
                  type="text"
                  className="flex-1 px-2 py-1 text-sm border border-border rounded-lg bg-surface text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
                  value={value?.toString() || ''}
                  onChange={(e) => handleSubFieldChange(subKey, e.target.value)}
                />
              )}
            </div>
          );
        })}

        {allowAddKeys && (
          <div className="flex gap-2 pt-2 border-t border-border">
            <input
              type="text"
              className="flex-1 px-2 py-1 text-sm border border-border rounded-lg bg-surface text-text-primary focus:outline-none focus:ring-1 focus:ring-violet-500"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder={rawT('common.newKeyName', 'New key name...')}
            />
            <Button variant="primary" size="sm" onClick={addNewKey}>
              {rawT('common.add', 'Add')}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ========== Number Renderer (Read-only) ========== */

export function NumberEditFieldRenderer({ field, item }: EditFieldRendererProps) {
  const t = useT();
  const value = getValueByPath(item, field.key);
  if (value === undefined || value === null) return null;

  const numValue = Number(value);
  const isScore = field.key.includes('Score') || field.key.includes('score');

  const getScoreBadgeClass = (score: number) => {
    if (score >= 8) return 'bg-green-600 text-white';
    if (score >= 5) return 'bg-yellow-500 text-white';
    return 'bg-red-600 text-white';
  };

  return (
    <div className="mb-3">
      <label className="block text-xs font-medium text-text-muted mb-1">
        {t(field.label)}:
      </label>
      {isScore ? (
        <div className="flex items-center gap-2">
          <span className={`inline-block px-3 py-1.5 rounded-full text-sm font-bold ${getScoreBadgeClass(numValue)}`}>
            {numValue}/10
          </span>
          <span className="text-xs text-text-muted italic">(Read-only)</span>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-sm text-text-primary font-medium">{numValue}</span>
          <span className="text-xs text-text-muted italic">(Read-only)</span>
        </div>
      )}
    </div>
  );
}

/* ========== Main EditFieldRenderer ========== */

export function EditFieldRenderer({ field, item, onChangeField }: EditFieldRendererProps) {
  switch (field.fieldType) {
    case 'text':
      return <TextEditFieldRenderer field={field} item={item} onChangeField={onChangeField} />;
    case 'textarea':
      return <TextAreaEditFieldRenderer field={field} item={item} onChangeField={onChangeField} />;
    case 'tags':
      return <TagsEditFieldRenderer field={field} item={item} onChangeField={onChangeField} />;
    case 'select':
      return <SelectEditFieldRenderer field={field} item={item} onChangeField={onChangeField} />;
    case 'object':
      return <ObjectEditFieldRenderer field={field} item={item} onChangeField={onChangeField} />;
    case 'number':
      return <NumberEditFieldRenderer field={field} item={item} onChangeField={onChangeField} />;
    default:
      return <TextEditFieldRenderer field={field} item={item} onChangeField={onChangeField} />;
  }
}

export default EditFieldRenderer;
