/**
 * StyleReferenceModal - Modal for selecting up to 2 style reference images
 *
 * Displays style references grouped in exclusive accordions.
 * Selected images are used as visual style guides for TTI generation.
 */

'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Check, Ban, ChevronDown } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import {
  STYLE_REFERENCES,
  STYLE_REFERENCE_GROUPS,
  type StyleReferenceGroupId,
} from '@/lib/config/illustration';
import { useExclusiveAccordion } from '@/lib/hooks/useExclusiveAccordion';
import { cn } from '@/lib/utils';
import { createClient as createBrowserClient } from '@/lib/supabase/client';

const MAX_STYLE_REFS = 1;

interface StyleReferenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
}

export function StyleReferenceModal({
  isOpen,
  onClose,
  selectedIds,
  onSelect,
}: StyleReferenceModalProps) {
  const { t } = useTranslation();
  const [localSelectedIds, setLocalSelectedIds] = useState<string[]>(selectedIds);
  const { toggle, isExpanded } = useExclusiveAccordion<StyleReferenceGroupId>('traditional');
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  // Build a lookup map: styleId → StyleReference
  const styleMap = useMemo(() => {
    const map = new Map(STYLE_REFERENCES.map((ref) => [ref.id, ref]));
    return map;
  }, []);

  // Batch-fetch signed URLs when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const filenames = STYLE_REFERENCES.map((ref) => ref.filename);
    const supabase = createBrowserClient();
    supabase.storage
      .from('illustration-style-references')
      .createSignedUrls(filenames, 3600)
      .then(({ data }) => {
        if (!data) return;
        const urlMap: Record<string, string> = {};
        data.forEach((item) => {
          if (item.signedUrl) {
            // item.path is the filename we requested
            const filename = filenames[data.indexOf(item)];
            if (filename) urlMap[filename] = item.signedUrl;
          }
        });
        setSignedUrls(urlMap);
      });
  }, [isOpen]);

  // Sync local state when modal opens
  useEffect(() => {
    if (isOpen) {
      setLocalSelectedIds(selectedIds);
    }
  }, [isOpen, selectedIds]);

  // Handle ESC key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleToggle = useCallback((id: string) => {
    setLocalSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= MAX_STYLE_REFS) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  }, []);

  const handleConfirm = useCallback(() => {
    onSelect(localSelectedIds);
    onClose();
  }, [localSelectedIds, onSelect, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-panel flex flex-col w-full h-full border-border overflow-hidden lg:rounded-xl lg:shadow-xl lg:border lg:max-w-6xl lg:mx-4 lg:h-auto lg:max-h-[85vh]">
        {/* Header — single row */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          <h2 className="text-lg font-semibold text-text-primary">
            {t('export.selectStyleReference', 'Select Style Reference')}
          </h2>
          <span className="text-xs text-text-muted">
            {t('export.styleRefMax', 'Select up to {{max}} style references', { max: MAX_STYLE_REFS })}
            {' '}&middot;{' '}
            {localSelectedIds.length}/{MAX_STYLE_REFS}
          </span>
          <button
            onClick={onClose}
            className="ml-auto p-1 rounded-lg hover:bg-highlight-hover transition-colors"
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Content — pb-16 reserves space so content isn't hidden behind floating bar */}
        <div className="flex-1 overflow-y-auto p-4 pb-20">
          {/* Clear all option */}
          <button
            onClick={() => setLocalSelectedIds([])}
            className={cn(
              'w-full flex items-center gap-3 p-3 mb-4 rounded-lg border transition-colors',
              localSelectedIds.length === 0
                ? 'border-violet-500 bg-violet-500/10'
                : 'border-border hover:border-violet-500/40'
            )}
          >
            <div className="w-12 h-12 rounded-md bg-surface flex items-center justify-center shrink-0">
              <Ban className="w-5 h-5 text-text-muted" />
            </div>
            <span className="text-sm text-text-primary font-medium">
              {t('export.noStyleReference', 'No style reference')}
            </span>
            {localSelectedIds.length === 0 && (
              <Check className="w-4 h-4 text-violet-500 ml-auto" />
            )}
          </button>

          {/* Grouped accordion sections */}
          <div className="space-y-2">
            {STYLE_REFERENCE_GROUPS.map((group) => {
              const open = isExpanded(group.id);
              const groupSelectedCount = group.styleIds.filter((id) =>
                localSelectedIds.includes(id)
              ).length;

              return (
                <div key={group.id} className="rounded-lg border border-border overflow-hidden">
                  {/* Accordion header */}
                  <button
                    onClick={() => toggle(group.id)}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-highlight-hover transition-colors"
                  >
                    <span className="text-sm font-semibold text-text-primary flex-1 text-left">
                      {t(group.nameKey)}
                    </span>
                    {groupSelectedCount > 0 && (
                      <span className="text-xs font-medium text-violet-500 bg-violet-500/10 px-2 py-0.5 rounded-full">
                        {groupSelectedCount}
                      </span>
                    )}
                    <span className="text-xs text-text-muted">{group.styleIds.length}</span>
                    <ChevronDown
                      className={cn(
                        'w-4 h-4 text-text-muted transition-transform',
                        open && 'rotate-180'
                      )}
                    />
                  </button>

                  {/* Accordion content */}
                  {open && (
                    <div className="px-4 pb-4">
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                        {group.styleIds.map((styleId) => {
                          const ref = styleMap.get(styleId);
                          if (!ref) return null;
                          const isSelected = localSelectedIds.includes(ref.id);
                          const selectionIndex = localSelectedIds.indexOf(ref.id);
                          return (
                            <button
                              key={ref.id}
                              onClick={() => handleToggle(ref.id)}
                              className={cn(
                                'relative rounded-lg border overflow-hidden transition-all group',
                                isSelected
                                  ? 'border-violet-500 ring-2 ring-violet-500/30'
                                  : 'border-border hover:border-violet-500/40'
                              )}
                            >
                              {/* Thumbnail */}
                              <div className="aspect-square bg-surface">
                                {signedUrls[ref.filename] && (
                                  // eslint-disable-next-line @next/next/no-img-element -- Supabase signed URL, not GDrive.
                                  <img
                                    // eslint-disable-next-line no-restricted-syntax -- Supabase signed URL, not GDrive.
                                    src={signedUrls[ref.filename]}
                                    alt={ref.description}
                                    className="w-full h-full object-cover"
                                    loading="lazy"
                                  />
                                )}
                              </div>
                              {/* Label */}
                              <div className="p-1.5 text-center">
                                <span className="text-xs text-text-primary font-medium leading-tight line-clamp-1">
                                  {t(ref.nameKey, ref.description)}
                                </span>
                              </div>
                              {/* Selected badge with index */}
                              {isSelected && (
                                <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-violet-500 flex items-center justify-center">
                                  <span className="text-[10px] font-bold text-white">{selectionIndex + 1}</span>
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Floating bottom bar: selection preview + action buttons */}
        <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none">
          {/* Selection preview */}
          <div className="flex items-center gap-2 pointer-events-auto">
            {localSelectedIds.map((id, idx) => {
              const ref = styleMap.get(id);
              if (!ref) return null;
              return (
                <div
                  key={id}
                  className="relative w-12 h-12 rounded-lg border-2 border-violet-500 overflow-hidden shadow-lg bg-surface"
                >
                  {signedUrls[ref.filename] && (
                    // eslint-disable-next-line @next/next/no-img-element -- Supabase signed URL, not GDrive.
                    <img
                      // eslint-disable-next-line no-restricted-syntax -- Supabase signed URL, not GDrive.
                      src={signedUrls[ref.filename]}
                      alt={ref.description}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute top-0 right-0 w-4 h-4 rounded-bl-md bg-violet-500 flex items-center justify-center">
                    <span className="text-[9px] font-bold text-white">{idx + 1}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 pointer-events-auto">
            <Button variant="secondary" className="bg-panel" onClick={onClose}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button variant="cta" onClick={handleConfirm}>
              {t('common.confirm', 'Confirm')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
