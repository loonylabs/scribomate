/**
 * EpubImagePicker — Modal for assigning images to EPUB pages.
 * Shows available moments grouped by section. User can select or remove an image.
 */

'use client';

import React, { useMemo } from 'react';
import { X, ImageOff } from 'lucide-react';
import { Button } from '@/components/design-system/Button';
import { cn } from '@/lib/utils';
import { GDriveImage } from '@/components/shared/GDriveImage';

export interface AvailableMoment {
  momentId: string;
  sectionId: string;
  sectionName: string;
  imageUrl: string;
  storagePath: string;
  aspectRatio?: string;
}

interface EpubImagePickerProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (momentId: string, imageUrl: string, storagePath: string) => void;
  onRemove: () => void;
  availableMoments: AvailableMoment[];
  currentMomentId?: string;
}

export function EpubImagePicker({
  isOpen,
  onClose,
  onSelect,
  onRemove,
  availableMoments,
  currentMomentId,
}: EpubImagePickerProps) {
  // Group moments by section
  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; moments: AvailableMoment[] }>();
    for (const m of availableMoments) {
      if (!map.has(m.sectionId)) {
        map.set(m.sectionId, { name: m.sectionName, moments: [] });
      }
      map.get(m.sectionId)!.moments.push(m);
    }
    return Array.from(map.entries());
  }, [availableMoments]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="bg-panel rounded-xl border border-border shadow-xl max-w-lg w-full mx-4 max-h-[80vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="text-sm font-semibold text-text-primary">Choose Image</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-text-muted hover:text-text-primary transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto p-4 space-y-4">
          {/* Remove image option */}
          <button
            type="button"
            onClick={() => {
              onRemove();
              onClose();
            }}
            className="w-full flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-highlight-hover transition-colors text-left"
          >
            <div className="w-12 h-12 rounded-md bg-highlight flex items-center justify-center flex-shrink-0">
              <ImageOff className="w-5 h-5 text-text-muted" />
            </div>
            <div>
              <p className="text-sm font-medium text-text-primary">Remove Image</p>
              <p className="text-xs text-text-muted">Convert to text-only page</p>
            </div>
          </button>

          {/* Moments by section */}
          {grouped.map(([sectionId, { name, moments }]) => (
            <div key={sectionId}>
              <p className="text-xs font-medium text-text-muted mb-2 uppercase tracking-wide">
                {name}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {moments.map((m) => {
                  const isCurrent = m.momentId === currentMomentId;
                  return (
                    <button
                      key={m.momentId}
                      type="button"
                      onClick={() => {
                        onSelect(m.momentId, m.imageUrl, m.storagePath);
                        onClose();
                      }}
                      className={cn(
                        'relative aspect-square rounded-lg overflow-hidden border-2 transition-all',
                        isCurrent
                          ? 'border-violet-500 ring-2 ring-violet-500/30'
                          : 'border-transparent hover:border-border'
                      )}
                    >
                      <GDriveImage
                        src={m.imageUrl}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                      {isCurrent && (
                        <div className="absolute inset-0 bg-violet-500/20 flex items-center justify-center">
                          <span className="text-[10px] font-bold text-white bg-violet-500 rounded px-1">
                            Current
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {availableMoments.length === 0 && (
            <p className="text-sm text-text-muted text-center py-4">
              No images available. Generate illustrations first.
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border">
          <Button variant="secondary" size="sm" onClick={onClose} fullWidth>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
