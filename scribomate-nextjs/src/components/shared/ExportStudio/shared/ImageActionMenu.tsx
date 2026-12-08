'use client';

import React, { useEffect, useRef, useState } from 'react';
import { MoreVertical, Loader2, type LucideIcon } from 'lucide-react';

export interface ImageActionMenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  tone?: 'default' | 'danger';
  /** Hide this specific item — allows conditional actions without rebuilding the array */
  hidden?: boolean;
}

interface ImageActionMenuProps {
  actions: ImageActionMenuItem[];
  /**
   * Extra classes on the root trigger button. The component is mobile-only;
   * the root always includes `lg:hidden` so desktop keeps its hover overlays.
   */
  className?: string;
  /** aria-label for the kebab trigger */
  triggerLabel?: string;
}

/**
 * Mobile-only (<lg) kebab-action menu for image thumbnails in ExportStudio galleries.
 * Touch devices can't trigger `:hover`, so hover-revealed action bars are replaced by
 * a single ⋮ button that pops a short menu. Desktop keeps its existing overlays.
 */
export function ImageActionMenu({
  actions,
  className = '',
  triggerLabel = 'Aktionen',
}: ImageActionMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [open]);

  const visibleActions = actions.filter((a) => !a.hidden);
  if (visibleActions.length === 0) return null;

  return (
    <div ref={rootRef} className={`lg:hidden ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        className="w-8 h-8 flex items-center justify-center rounded-full bg-black/60 backdrop-blur-sm text-white shadow-md active:bg-black/80"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-10 z-30 min-w-[180px] rounded-lg border border-border bg-panel shadow-xl overflow-hidden"
        >
          {visibleActions.map((a) => {
            const Icon = a.icon;
            const toneClasses =
              a.tone === 'danger'
                ? 'text-danger hover:bg-danger/10'
                : 'text-text-primary hover:bg-highlight-hover';
            return (
              <button
                key={a.id}
                type="button"
                role="menuitem"
                disabled={a.disabled || a.loading}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  a.onClick();
                }}
                className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${toneClasses}`}
              >
                {a.loading ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Icon className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">{a.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
