/**
 * EPUB Template Registry
 *
 * Central registry mapping EpubPageTemplate types to their React components
 * and metadata (label, icon, image requirement).
 */

import type { EpubPage, EpubPageTemplate } from '@/shared/types/tti.layout.types';
import { ImageTopTemplate } from './ImageTopTemplate';
import { ImageBottomTemplate } from './ImageBottomTemplate';
import { ImageLeftTemplate } from './ImageLeftTemplate';
import { FullscreenOverlayTemplate } from './FullscreenOverlayTemplate';
import { TextOnlyTemplate } from './TextOnlyTemplate';

export interface TemplateProps {
  page: EpubPage;
  isEditing: boolean;
  onTextChange?: (text: string) => void;
}

export interface TemplateRegistryEntry {
  component: React.ComponentType<TemplateProps>;
  label: string;
  icon: string;
  requiresImage: boolean;
}

export const TEMPLATE_REGISTRY: Record<EpubPageTemplate, TemplateRegistryEntry> = {
  'image-top': {
    component: ImageTopTemplate,
    label: 'Image Top',
    icon: 'LayoutPanelTop',
    requiresImage: true,
  },
  'image-bottom': {
    component: ImageBottomTemplate,
    label: 'Image Bottom',
    icon: 'PanelBottom',
    requiresImage: true,
  },
  'image-left': {
    component: ImageLeftTemplate,
    label: 'Image Left',
    icon: 'LayoutPanelLeft',
    requiresImage: true,
  },
  'fullscreen-overlay': {
    component: FullscreenOverlayTemplate,
    label: 'Fullscreen',
    icon: 'Maximize',
    requiresImage: true,
  },
  'text-only': {
    component: TextOnlyTemplate,
    label: 'Text Only',
    icon: 'AlignLeft',
    requiresImage: false,
  },
};

export const TEMPLATE_KEYS = Object.keys(TEMPLATE_REGISTRY) as EpubPageTemplate[];

export { ImageTopTemplate, ImageBottomTemplate, ImageLeftTemplate, FullscreenOverlayTemplate, TextOnlyTemplate };
