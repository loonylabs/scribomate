/**
 * Overlay Presets Configuration — Complete Layout Definitions
 *
 * Each preset is a full thumbnail layout: overlay shape + fixed text position + default colors.
 * The user can customize colors/opacity/font but NOT the text position — it's locked to the
 * shape's legibility zone.
 *
 * Based on the top 10 most effective YouTube thumbnail composition patterns.
 */

import type { ThumbnailTextPosition } from '@/types/series.types';

// ============================================
// TYPES
// ============================================

export type OverlayPresetId =
  | 'bottom-bar'
  | 'top-banner'
  | 'diagonal-split'
  | 'side-panel-left'
  | 'side-panel-right'
  | 'cinematic-fade'
  | 'full-darken'
  | 'vignette'
  | 'left-fade'
  | 'trapezoid-bottom';

export interface OverlayPresetDefaults {
  /** Default overlay color hex */
  overlayColor: string;
  /** Default overlay opacity 0..1 */
  overlayOpacity: number;
  /** Default title text color */
  titleColor: string;
  /** Default subtitle text color */
  subtitleColor: string;
}

export interface OverlayPreset {
  id: OverlayPresetId;
  /** Display label (i18n key: export.overlay.{id}) */
  labelEn: string;
  /** Short description for tooltip */
  descriptionEn: string;
  /** Fixed text position — locked to the shape's legibility zone */
  textPosition: ThumbnailTextPosition;
  /** Text horizontal alignment within the legibility zone */
  textAlign: 'left' | 'center' | 'right';
  /** Recommended defaults when this preset is selected */
  defaults: OverlayPresetDefaults;
}

// ============================================
// PRESET REGISTRY
// ============================================

export const OVERLAY_PRESETS: OverlayPreset[] = [
  {
    id: 'bottom-bar',
    labelEn: 'Bottom Bar',
    descriptionEn: 'Dark bar at the bottom — classic YouTube style',
    textPosition: 'bottom-center',
    textAlign: 'center',
    defaults: { overlayColor: '#000000', overlayOpacity: 0.8, titleColor: '#FFFFFF', subtitleColor: '#CCCCCC' },
  },
  {
    id: 'top-banner',
    labelEn: 'Top Banner',
    descriptionEn: 'Bold banner at the top — headline style',
    textPosition: 'top-center',
    textAlign: 'center',
    defaults: { overlayColor: '#DC2626', overlayOpacity: 1.0, titleColor: '#FFFFFF', subtitleColor: '#FEE2E2' },
  },
  {
    id: 'diagonal-split',
    labelEn: 'Diagonal Split',
    descriptionEn: 'Angled color block on the right — dynamic energy',
    textPosition: 'middle-right',
    textAlign: 'center',
    defaults: { overlayColor: '#1D4ED8', overlayOpacity: 0.95, titleColor: '#FFFFFF', subtitleColor: '#BFDBFE' },
  },
  {
    id: 'side-panel-left',
    labelEn: 'Side Panel Left',
    descriptionEn: 'Color panel on the left — magazine layout',
    textPosition: 'middle-left',
    textAlign: 'left',
    defaults: { overlayColor: '#1E293B', overlayOpacity: 0.95, titleColor: '#FFFFFF', subtitleColor: '#94A3B8' },
  },
  {
    id: 'side-panel-right',
    labelEn: 'Side Panel Right',
    descriptionEn: 'Color panel on the right — magazine layout',
    textPosition: 'middle-right',
    textAlign: 'right',
    defaults: { overlayColor: '#1E293B', overlayOpacity: 0.95, titleColor: '#FFFFFF', subtitleColor: '#94A3B8' },
  },
  {
    id: 'cinematic-fade',
    labelEn: 'Cinematic Fade',
    descriptionEn: 'Gradient fading up from bottom — film style',
    textPosition: 'bottom-center',
    textAlign: 'center',
    defaults: { overlayColor: '#000000', overlayOpacity: 0.85, titleColor: '#FFFFFF', subtitleColor: '#D1D5DB' },
  },
  {
    id: 'full-darken',
    labelEn: 'Full Darken',
    descriptionEn: 'Entire image darkened — bold centered text',
    textPosition: 'middle-center',
    textAlign: 'center',
    defaults: { overlayColor: '#000000', overlayOpacity: 0.5, titleColor: '#FFFFFF', subtitleColor: '#E5E7EB' },
  },
  {
    id: 'vignette',
    labelEn: 'Vignette',
    descriptionEn: 'Dark edges fading to center — cinematic focus',
    textPosition: 'middle-center',
    textAlign: 'center',
    defaults: { overlayColor: '#000000', overlayOpacity: 0.7, titleColor: '#FFFFFF', subtitleColor: '#D1D5DB' },
  },
  {
    id: 'left-fade',
    labelEn: 'Left Fade',
    descriptionEn: 'Gradient fading from left — editorial style',
    textPosition: 'middle-left',
    textAlign: 'left',
    defaults: { overlayColor: '#000000', overlayOpacity: 0.85, titleColor: '#FFFFFF', subtitleColor: '#D1D5DB' },
  },
  {
    id: 'trapezoid-bottom',
    labelEn: 'Trapezoid Bottom',
    descriptionEn: 'Angled shape at the bottom — dynamic lower third',
    textPosition: 'bottom-center',
    textAlign: 'center',
    defaults: { overlayColor: '#000000', overlayOpacity: 0.8, titleColor: '#FFFFFF', subtitleColor: '#CCCCCC' },
  },
];

// ============================================
// SHAPE RENDERING
// ============================================

/**
 * Draw the overlay shape onto a Canvas 2D context.
 * Does NOT draw text — that's handled separately using the preset's textPosition.
 */
export function drawOverlayPreset(
  ctx: CanvasRenderingContext2D,
  presetId: OverlayPresetId,
  color: string,
  opacity: number,
  width: number,
  height: number,
): void {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = color;

  switch (presetId) {
    case 'bottom-bar':
      ctx.fillRect(0, height * 0.75, width, height * 0.25);
      break;

    case 'top-banner':
      ctx.fillRect(0, 0, width, height * 0.25);
      break;

    case 'diagonal-split': {
      // Right-side polygon with diagonal divider
      ctx.beginPath();
      ctx.moveTo(width * 0.55, 0);
      ctx.lineTo(width, 0);
      ctx.lineTo(width, height);
      ctx.lineTo(width * 0.40, height);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'side-panel-left':
      ctx.fillRect(0, 0, width * 0.40, height);
      break;

    case 'side-panel-right':
      ctx.fillRect(width * 0.60, 0, width * 0.40, height);
      break;

    case 'cinematic-fade': {
      const grad = ctx.createLinearGradient(0, height, 0, height * 0.35);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      break;
    }

    case 'full-darken':
      ctx.fillRect(0, 0, width, height);
      break;

    case 'vignette': {
      const gradient = ctx.createRadialGradient(
        width / 2, height / 2, Math.min(width, height) * 0.25,
        width / 2, height / 2, Math.max(width, height) * 0.7,
      );
      gradient.addColorStop(0, 'transparent');
      gradient.addColorStop(1, color);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
      break;
    }

    case 'left-fade': {
      const gradLR = ctx.createLinearGradient(0, 0, width * 0.55, 0);
      gradLR.addColorStop(0, color);
      gradLR.addColorStop(1, 'transparent');
      ctx.fillStyle = gradLR;
      ctx.fillRect(0, 0, width, height);
      break;
    }

    case 'trapezoid-bottom': {
      const inset = width * 0.12;
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(width, height);
      ctx.lineTo(width - inset, height * 0.70);
      ctx.lineTo(inset, height * 0.70);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

// ============================================
// HELPERS
// ============================================

/** Look up a preset by ID */
export function getOverlayPreset(id: OverlayPresetId): OverlayPreset | undefined {
  return OVERLAY_PRESETS.find((p) => p.id === id);
}
