// src/components/shared/panels/EntityPanelEditMode.tsx
'use client';

import React from 'react';
import { FileEdit } from 'lucide-react';
import { EditFieldRenderer } from './EditFieldRenderers';
import { EntityPanelControls } from './EntityPanelControls';
import type { EntityFieldConfig } from '@/lib/config/entities/types';
import { Button } from '@/components/design-system';
import { logger } from '@/lib/logging';

interface EntityPanelEditModeProps {
  entityType: string;
  editingItem: any;
  entityFields: EntityFieldConfig[];
  onSave: () => void;
  onCancel: () => void;
  onChangeField: (fieldKey: string, value: any) => void;
}

export function EntityPanelEditMode({
  entityType,
  editingItem,
  entityFields,
  onSave,
  onCancel,
  onChangeField
}: EntityPanelEditModeProps) {
  // Filter and sort editable fields
  const editableFields = entityFields
    .filter((field) => field.edit?.editable)
    .sort((a, b) => (a.edit?.order || 0) - (b.edit?.order || 0));

  // Content viewer availability (for future implementation)
  const contentViewerField = entityFields.find((f) => f.contentViewer?.enabled);
  const canOpenDialog = !!contentViewerField && !!editingItem;

  return (
    <div className="space-y-3">
      {/* Content Editor Button placeholder (for large text fields) */}
      {canOpenDialog && (
        <div className="flex justify-end mb-2">
          <Button
            variant="cta"
            size="icon"
            onClick={() => {
              // TODO: Implement content dialog
              logger.debug('Open content editor', { context: 'EntityPanelEditMode', metadata: { fieldKey: contentViewerField?.key } });
            }}
            title="Open content editor"
          >
            <FileEdit className="w-4 h-4" />
          </Button>
        </div>
      )}

      {/* Render editable fields */}
      {editableFields.map((field) => (
        <EditFieldRenderer
          key={field.key}
          field={field}
          item={editingItem}
          onChangeField={onChangeField}
        />
      ))}

      {/* Save/Cancel Controls */}
      <EntityPanelControls onSave={onSave} onCancel={onCancel} />
    </div>
  );
}

export default EntityPanelEditMode;
