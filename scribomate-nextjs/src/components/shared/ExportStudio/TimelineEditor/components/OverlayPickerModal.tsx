'use client';

/**
 * OverlayPickerModal Component
 *
 * Modal for selecting overlay effect images to add to the timeline.
 * Features:
 * - Category filter dropdown
 * - Grid gallery of overlay items (quadratic cards)
 * - Image thumbnail preview
 * - Name, category icon display
 *
 * Follows SFXPickerModal pattern exactly.
 *
 * @since Overlay Track Feature
 */

import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Layers } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/design-system/Button';
import { RichTooltip } from '@/components/shared/RichTooltip';
import type { OverlayFile } from '@/lib/services/overlayStorage.service';

import { apiFetch } from '@/lib/api/apiFetch';
/**
 * Category icon mapping
 */
const CATEGORY_ICONS: Record<string, string> = {
  sparkles: '\u2728',
  stars: '\u2B50',
  confetti: '\uD83C\uDF89',
  frames: '\uD83D\uDDBC\uFE0F',
  decorations: '\uD83C\uDF80',
  nature: '\uD83C\uDF3F',
  weather: '\u2601\uFE0F',
  magical: '\uD83E\uDE84',
};

interface OverlayPickerModalProps {
  /** Whether the modal is visible */
  visible: boolean;
  /** Close the modal */
  onClose: () => void;
  /** Callback when an overlay is selected */
  onSelect: (overlay: OverlayFile) => void;
}

/**
 * Single overlay item card in the picker (quadratic layout)
 */
function OverlayItem({
  overlay,
  onSelect,
}: {
  overlay: OverlayFile;
  onSelect: () => void;
}) {
  // Get category icon
  const categoryIcon = CATEGORY_ICONS[overlay.category.toLowerCase()] || '\uD83D\uDDBC\uFE0F';

  return (
    <div
      onClick={onSelect}
      className="relative w-full aspect-square rounded-lg border border-border bg-surface hover:bg-highlight-hover hover:border-amber-500/50 transition-colors p-3 flex flex-col items-center justify-center gap-2 group cursor-pointer"
    >
      {/* Image preview */}
      <div className="w-full h-20 rounded flex items-center justify-center bg-highlight">
        <img
          // eslint-disable-next-line no-restricted-syntax -- overlay.url is a Supabase signed URL from the overlay-effects bucket.
          src={overlay.url}
          alt={overlay.name}
          className="max-w-full max-h-full object-contain"
          loading="lazy"
        />
      </div>

      {/* Name */}
      <p className="text-xs font-medium text-text-primary truncate w-full text-center group-hover:text-amber-600 dark:group-hover:text-amber-400">
        {overlay.name.replace(/\.\w+$/, '')}
      </p>

      {/* Category */}
      <p className="text-xs text-text-muted truncate w-full text-center">
        {categoryIcon} {overlay.category}
      </p>
    </div>
  );
}

/**
 * Overlay Picker Modal
 */
export function OverlayPickerModal({
  visible,
  onClose,
  onSelect,
}: OverlayPickerModalProps) {
  const { t } = useTranslation();
  const [overlayFiles, setOverlayFiles] = useState<OverlayFile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Fetch overlay files on mount
  useEffect(() => {
    if (!visible) return;

    const fetchOverlays = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await apiFetch('/api/overlays/list');
        const data = await response.json();

        if (!data.success) {
          throw new Error(data.error || 'Failed to load overlay files');
        }

        setOverlayFiles(data.data || []);
      } catch (err) {
        console.error('[OverlayPickerModal] Failed to fetch overlays:', err);
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setIsLoading(false);
      }
    };

    fetchOverlays();
  }, [visible]);

  // Extract unique categories
  const categories = useMemo(() => {
    const uniqueCategories = new Set(overlayFiles.map((o) => o.category));
    return ['all', ...Array.from(uniqueCategories).sort()];
  }, [overlayFiles]);

  // Filter overlays by selected category
  const filteredOverlays = useMemo(() => {
    if (selectedCategory === 'all') return overlayFiles;
    return overlayFiles.filter((o) => o.category === selectedCategory);
  }, [overlayFiles, selectedCategory]);

  // Handle overlay selection
  const handleSelect = (overlay: OverlayFile) => {
    onSelect(overlay);
    onClose();
  };

  // Keyboard shortcuts
  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  if (!visible) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('export.timelineEditor.overlayPicker.title', 'Select Overlay Effect')}
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10000] animate-in fade-in duration-200 p-4"
      onClick={onClose}
    >
      <div
        className="bg-panel border border-border rounded-lg shadow-2xl w-full max-w-4xl max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <h2 className="text-lg font-semibold text-text-primary">
            {t('export.timelineEditor.overlayPicker.title', 'Select Overlay Effect')}
          </h2>
          <RichTooltip content={t('common.close', 'Close (Esc)')} size="compact">
            <button
              onClick={onClose}
              className="p-2 text-text-primary hover:bg-red-600 hover:text-white rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </RichTooltip>
        </div>

        {/* Category Filter */}
        <div className="px-6 py-3 border-b border-border flex-shrink-0">
          <label className="flex items-center gap-2">
            <span className="text-sm font-medium text-text-secondary">
              {t('export.timelineEditor.overlayPicker.category', 'Category:')}
            </span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-border bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'all'
                    ? t('export.timelineEditor.overlayPicker.allCategories', 'All')
                    : cat.charAt(0).toUpperCase() + cat.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {isLoading && (
            <div className="flex items-center justify-center h-48 text-text-muted">
              {t('common.loading', 'Loading...')}
            </div>
          )}

          {error && (
            <div className="flex items-center justify-center h-48 text-red-500">
              {error}
            </div>
          )}

          {!isLoading && !error && filteredOverlays.length === 0 && (
            <div className="flex items-center justify-center h-48 text-text-muted">
              {t('export.timelineEditor.overlayPicker.noOverlays', 'No overlay effects available')}
            </div>
          )}

          {!isLoading && !error && filteredOverlays.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {filteredOverlays.map((overlay) => (
                <OverlayItem key={overlay.url} overlay={overlay} onSelect={() => handleSelect(overlay)} />
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-border flex justify-end gap-2 flex-shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.cancel', 'Cancel')}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
