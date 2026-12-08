/**
 * EpubTemplateSelector — Horizontal icon bar for selecting page layout templates.
 * Shows 4 template options with the active one highlighted.
 * Image-requiring templates are disabled when the page has no image.
 */

'use client';

import React from 'react';
import {
  LayoutPanelTop,
  PanelBottom,
  LayoutPanelLeft,
  Maximize,
  AlignLeft,
} from 'lucide-react';
import type { EpubPageTemplate } from '@/shared/types/tti.layout.types';
import { TEMPLATE_REGISTRY, TEMPLATE_KEYS } from './templates';
import { cn } from '@/lib/utils';
import { RichTooltip } from '@/components/shared/RichTooltip';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutPanelTop,
  PanelBottom,
  LayoutPanelLeft,
  Maximize,
  AlignLeft,
};

interface EpubTemplateSelectorProps {
  activeTemplate: EpubPageTemplate;
  hasImage: boolean;
  onTemplateChange: (template: EpubPageTemplate) => void;
}

export function EpubTemplateSelector({
  activeTemplate,
  hasImage,
  onTemplateChange,
}: EpubTemplateSelectorProps) {
  return (
    <div className="flex items-center gap-1.5">
      {TEMPLATE_KEYS.map((key) => {
        const entry = TEMPLATE_REGISTRY[key];
        const Icon = ICON_MAP[entry.icon];
        const isActive = activeTemplate === key;
        const isDisabled = entry.requiresImage && !hasImage;

        return (
          <RichTooltip key={key} content={entry.label} size="compact">
            <button
              type="button"
              onClick={() => onTemplateChange(key)}
              disabled={isDisabled}
              aria-label={`Template: ${entry.label}`}
              aria-pressed={isActive}
              className={cn(
                'inline-flex items-center justify-center w-8 h-8 rounded-lg transition-all duration-150',
                isActive
                  ? 'bg-violet-500/20 text-violet-500 ring-1 ring-violet-500/40'
                  : 'bg-highlight text-text-muted hover:bg-highlight-hover hover:text-text-primary',
                isDisabled && 'opacity-40 cursor-not-allowed'
              )}
            >
              {Icon && <Icon className="w-4 h-4" />}
            </button>
          </RichTooltip>
        );
      })}
    </div>
  );
}
