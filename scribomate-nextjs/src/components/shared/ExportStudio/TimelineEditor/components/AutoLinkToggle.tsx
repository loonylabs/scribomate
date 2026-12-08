'use client';

/**
 * AutoLinkToggle Component
 *
 * Toggle for linking animation with previous clip.
 * When enabled, start values are copied from previous clip's end values.
 *
 * Story 4: Animation System
 */

import React from 'react';
import { Link2, LinkIcon } from 'lucide-react';
import type { AutoLinkToggleProps } from '../TimelineEditor.types';

/**
 * AutoLinkToggle shows linking status and allows enabling auto-link.
 * Auto-link creates seamless transitions between clips of the same image.
 */
export function AutoLinkToggle({
  isLinked,
  onLink,
  previousClipTitle,
}: AutoLinkToggleProps) {
  return (
    <div
      className={`
        flex items-center gap-3 p-3 rounded-md border
        transition-colors
        ${isLinked
          ? 'bg-accent-mint/10 border-accent-mint/30'
          : 'bg-surface border-border hover:bg-highlight-hover cursor-pointer'
        }
      `}
      onClick={!isLinked ? onLink : undefined}
      role={!isLinked ? 'button' : undefined}
      tabIndex={!isLinked ? 0 : undefined}
      onKeyDown={(e) => {
        if (!isLinked && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onLink();
        }
      }}
    >
      {/* Icon */}
      <div
        className={`
          flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center
          ${isLinked ? 'bg-accent-mint/20 text-accent-mint' : 'bg-surface text-text-muted'}
        `}
      >
        {isLinked ? <Link2 size={18} /> : <LinkIcon size={18} />}
      </div>

      {/* Text */}
      <div className="flex-1 min-w-0">
        <div
          className={`text-sm font-medium ${isLinked ? 'text-accent-mint' : 'text-text-primary'}`}
        >
          {isLinked ? 'Linked with previous clip' : 'Link with previous clip'}
        </div>
        <div className="text-xs text-text-muted truncate">
          {isLinked
            ? `Continues from "${previousClipTitle}"`
            : `Start where "${previousClipTitle}" ends`}
        </div>
      </div>

      {/* Status indicator */}
      {isLinked && (
        <div className="flex-shrink-0">
          <div className="w-2 h-2 rounded-full bg-accent-mint animate-pulse" />
        </div>
      )}
    </div>
  );
}
