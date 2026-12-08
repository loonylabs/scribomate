// src/components/shared/panels/EntityPanelControls.tsx
'use client';

import React from 'react';
import { X, Check } from 'lucide-react';
import { Button } from '@/components/design-system';

interface EntityPanelControlsProps {
  onSave: () => void;
  onCancel: () => void;
  saveLabel?: string;
  cancelLabel?: string;
  isLoading?: boolean;
}

export function EntityPanelControls({
  onSave,
  onCancel,
  saveLabel = 'Save',
  cancelLabel = 'Cancel',
  isLoading = false
}: EntityPanelControlsProps) {
  return (
    <div className="flex gap-2 justify-end mt-4 pt-3 border-t border-gray-200 dark:border-border-border">
      <Button variant="secondary" size="md" onClick={onCancel} disabled={isLoading}>
        <X className="w-3.5 h-3.5" />
        <span>{cancelLabel}</span>
      </Button>

      <Button variant="success" size="md" onClick={onSave} isLoading={isLoading}>
        <Check className="w-3.5 h-3.5" />
        <span>{saveLabel}</span>
      </Button>
    </div>
  );
}

export default EntityPanelControls;
