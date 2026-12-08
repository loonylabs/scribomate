// src/components/shared/sidepanel/ImportExportView/ImportExportView.tsx
'use client';

/**
 * ImportExportView component for importing/exporting book data
 * Provides full backup functionality
 */
import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileInput, FileOutput, Trash2, Loader2, CheckCircle, Save, Library } from 'lucide-react';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { useConfirmDialog } from '@/lib/contexts/ConfirmDialogContext';
import { logger } from '@/lib/logging';

// Variant styles for additional action buttons
const VARIANT_STYLES = {
  primary: 'bg-gradient-to-r from-indigo-600 to-purple-600 dark:from-purple-600 dark:to-cyan-600',
  info: 'bg-gradient-to-r from-blue-600 to-cyan-600 dark:from-blue-500 dark:to-cyan-500',
  success: 'bg-gradient-to-r from-green-600 to-emerald-600 dark:from-green-500 dark:to-emerald-500',
} as const;

interface AdditionalAction {
  id: string;
  label: string;
  icon: 'save' | 'download' | 'upload' | 'trash' | 'library';
  onClick: () => void;
  variant?: 'primary' | 'info' | 'success';
  disabled?: boolean;
}

interface ImportExportViewProps {
  onReset?: () => Promise<void>;
  additionalActions?: AdditionalAction[];
}

const ICON_MAP = {
  save: Save,
  download: FileOutput,
  upload: FileInput,
  trash: Trash2,
  library: Library,
};

export function ImportExportView({
  onReset,
  additionalActions,
}: ImportExportViewProps) {
  const { t } = useTranslation();
  const { data: scribomateBookData, updateData, resetData } = useScribomateBookStorage();
  const { confirmAsync } = useConfirmDialog();

  // State for loading indicators
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [importSuccess, setImportSuccess] = useState(false);

  // Ref for hidden file input
  const fileInputRef = useRef<HTMLInputElement>(null);

  /**
   * File import handler
   */
  const handleImport = useCallback(() => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  }, []);

  /**
   * File change handler
   */
  const handleFileChange = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setIsImporting(true);
    try {
      const file = files[0];
      const text = await file.text();
      const importedData = JSON.parse(text);

      // Validate ScribomateBookData structure
      if (!importedData.book || !importedData.ui || !importedData._meta) {
        throw new Error('Invalid format: Expected ScribomateBookData structure (book, ui, _meta)');
      }

      logger.debug('Importing unified storage', {
        context: 'ImportExportView',
        metadata: {
          hasBook: !!importedData.book,
          hasUI: !!importedData.ui,
          hasMeta: !!importedData._meta,
          version: importedData._meta?.version,
          sectionsCount: Object.keys(importedData.book?.sections || {}).length,
        },
      });

      // Confirm with user
      const confirmed = await confirmAsync({
        title: t('import.confirmTitle', 'Import Data?'),
        message: t('import.confirmMessage', 'This will replace ALL current data with imported data. Continue?'),
        confirmText: t('common.continue', 'Continue'),
        cancelText: t('common.cancel', 'Cancel'),
        destructive: true,
      });

      if (confirmed) {
        await updateData(() => importedData);
        setImportSuccess(true);
        setTimeout(() => setImportSuccess(false), 3000);
        logger.debug('Import completed successfully', { context: 'ImportExportView' });
      }

      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (error) {
      logger.error('Import error', { context: 'ImportExportView', error: String(error) });
      alert(t('import.errorMessage', 'Please check if the file is a valid ScribomateBookData JSON.'));
    } finally {
      setIsImporting(false);
    }
  }, [updateData, confirmAsync, t]);

  /**
   * File export handler
   */
  const handleExport = useCallback(() => {
    setIsExporting(true);
    try {
      const jsonData = JSON.stringify(scribomateBookData, null, 2);
      logger.debug('Exporting unified storage (scribomate_book_data)', { context: 'ImportExportView' });

      const blob = new Blob([jsonData], { type: 'application/json' });
      const url = URL.createObjectURL(blob);

      // Generate filename with date
      const now = new Date();
      const dateStr = `${now.getFullYear()}-${(now.getMonth() + 1).toString().padStart(2, '0')}-${now.getDate().toString().padStart(2, '0')}`;
      const filename = `scribomate-full-backup-${dateStr}.json`;

      // Create and click download link
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();

      // Cleanup
      URL.revokeObjectURL(url);
      document.body.removeChild(a);

      logger.debug('Exported file', { context: 'ImportExportView', metadata: { filename } });
    } catch (error) {
      logger.error('Export error', { context: 'ImportExportView', error: String(error) });
      alert('Error exporting file.');
    } finally {
      setIsExporting(false);
    }
  }, [scribomateBookData]);

  /**
   * Reset handler
   */
  const handleReset = useCallback(async () => {
    const confirmed = await confirmAsync({
      title: t('importExport.resetConfirmTitle', 'Reset All Data?'),
      message: t('importExport.resetConfirmMessage', 'This will delete ALL your book data. This action cannot be undone.'),
      confirmText: t('common.reset', 'Reset'),
      cancelText: t('common.cancel', 'Cancel'),
      destructive: true,
    });

    if (confirmed) {
      if (onReset) {
        await onReset();
      } else if (resetData) {
        await resetData();
      }
    }
  }, [confirmAsync, t, onReset, resetData]);

  return (
    <div className="p-4">
      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".json"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <h3 className="text-lg font-semibold text-text-primary mb-2">
        {t('importExport.title', 'Import/Export:')}
      </h3>

      <p className="text-sm text-text-secondary mb-4 leading-relaxed">
        {t(
          'importExport.description',
          'Export creates a complete backup of your book including all data (metadata, sections, content, UI state). Import restores from a backup file.'
        )}
      </p>

      <div className="space-y-3">
        {/* Additional Actions (rendered first) */}
        {additionalActions && additionalActions.length > 0 && additionalActions.map((action) => {
          const bgClass = action.variant ? VARIANT_STYLES[action.variant] : VARIANT_STYLES.primary;
          const IconComponent = ICON_MAP[action.icon] || FileOutput;

          return (
            <button
              key={action.id}
              type="button"
              onClick={action.onClick}
              disabled={action.disabled}
              className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-white ${bgClass} hover:shadow-lg transition-all ${
                action.disabled ? 'opacity-70 cursor-not-allowed' : 'hover:scale-[1.02]'
              }`}
            >
              <IconComponent className="w-5 h-5" />
              <span>{action.label}</span>
            </button>
          );
        })}

        {/* Import Button */}
        <button
          type="button"
          onClick={handleImport}
          disabled={isImporting}
          className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 dark:from-purple-600 dark:to-cyan-600 hover:shadow-lg transition-all ${
            isImporting ? 'opacity-70 cursor-not-allowed' : 'hover:scale-[1.02]'
          }`}
        >
          {isImporting ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : importSuccess ? (
            <CheckCircle className="w-5 h-5" />
          ) : (
            <FileInput className="w-5 h-5" />
          )}
          <span>{t('importExport.importJSON', 'Import Backup')}</span>
        </button>

        {/* Export Button */}
        <button
          type="button"
          onClick={handleExport}
          disabled={isExporting}
          className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-white bg-gradient-to-r from-indigo-600 to-purple-600 dark:from-purple-600 dark:to-cyan-600 hover:shadow-lg transition-all ${
            isExporting ? 'opacity-70 cursor-not-allowed' : 'hover:scale-[1.02]'
          }`}
        >
          {isExporting ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <FileOutput className="w-5 h-5" />
          )}
          <span>{t('importExport.exportJSON', 'Export Full Backup')}</span>
        </button>

        {/* Reset Button */}
        <button
          type="button"
          onClick={handleReset}
          disabled={isImporting || isExporting}
          className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-white bg-red-500 hover:bg-red-600 hover:shadow-lg transition-all ${
            isImporting || isExporting ? 'opacity-70 cursor-not-allowed' : 'hover:scale-[1.02]'
          }`}
        >
          <Trash2 className="w-5 h-5" />
          <span>{t('importExport.resetData', 'Reset All Data')}</span>
        </button>
      </div>
    </div>
  );
}

export default ImportExportView;
