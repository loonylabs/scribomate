'use client';

// src/components/layout/UnifiedSidepanel/renderers/ImportExportRenderer.tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Upload, FileJson, FileText, LucideIcon } from 'lucide-react';
import { ImportExportAction } from '../types';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logging';

interface ImportExportRendererProps {
  actions?: ImportExportAction[];
}

// Icon mapping
const iconMap: Record<string, LucideIcon> = {
  download: Download,
  'download-outline': Download,
  upload: Upload,
  'upload-outline': Upload,
  'file-export': FileJson,
  'file-import': FileText,
  'code-json': FileJson,
};

const getIcon = (icon: string | LucideIcon): LucideIcon => {
  if (typeof icon === 'string') {
    return iconMap[icon] || FileText;
  }
  return icon;
};

const variantClasses: Record<string, string> = {
  primary: 'bg-purple-500 hover:bg-purple-600 text-white',
  secondary: 'bg-highlight hover:bg-highlight-hover text-text-secondary',
  info: 'bg-blue-500 hover:bg-blue-600 text-white',
  success: 'bg-green-500 hover:bg-green-600 text-white',
  warning: 'bg-amber-500 hover:bg-amber-600 text-white',
  danger: 'bg-red-500 hover:bg-red-600 text-white',
};

/**
 * ImportExportRenderer - Displays import/export action buttons
 */
export const ImportExportRenderer: React.FC<ImportExportRendererProps> = ({ actions }) => {
  const { t } = useTranslation();

  // Default actions if none provided
  const defaultActions: ImportExportAction[] = [
    {
      id: 'export-json',
      label: t('export.json', 'Export as JSON'),
      icon: 'file-export',
      variant: 'primary',
      onClick: () => logger.debug('Export JSON clicked', { context: 'ImportExportRenderer' }),
    },
    {
      id: 'import-json',
      label: t('import.json', 'Import from JSON'),
      icon: 'file-import',
      variant: 'secondary',
      onClick: () => logger.debug('Import JSON clicked', { context: 'ImportExportRenderer' }),
    },
  ];

  const displayActions = actions && actions.length > 0 ? actions : defaultActions;

  return (
    <div className="p-4 space-y-3">
      <h3 className="text-sm font-semibold text-text-secondary mb-4">
        {t('importExport.title', 'Import & Export')}
      </h3>

      <div className="space-y-2">
        {displayActions.map((action) => {
          const IconComponent = getIcon(action.icon);
          const variant = action.variant || 'secondary';

          return (
            <button
              key={action.id}
              onClick={action.onClick}
              className={cn(
                'w-full flex items-center gap-3 px-4 py-3 rounded-lg font-medium transition-colors',
                variantClasses[variant]
              )}
            >
              <IconComponent className="w-5 h-5" />
              <span>{action.label}</span>
            </button>
          );
        })}
      </div>

      <p className="text-xs text-text-muted mt-4">
        {t('importExport.hint', 'Use these options to backup or restore your data.')}
      </p>
    </div>
  );
};

export default ImportExportRenderer;
