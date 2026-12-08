/**
 * Text Effect Presets for Thumbnail Compose Mode
 *
 * Each preset sets outline + shadow defaults. User can adjust values after selection.
 */

export type TextEffectPresetId = 'none' | 'outline' | 'shadow' | 'outline-shadow' | 'glow';

export interface TextEffectPreset {
  id: TextEffectPresetId;
  labelEn: string;
  descriptionEn: string;
  outline: { enabled: boolean; color: string; width: number };
  shadow: { enabled: boolean; color: string; blur: number; offsetX: number; offsetY: number };
}

export const TEXT_EFFECT_PRESETS: TextEffectPreset[] = [
  {
    id: 'none',
    labelEn: 'None',
    descriptionEn: 'Clean text without effects',
    outline: { enabled: false, color: '#000000', width: 0 },
    shadow: { enabled: false, color: '#000000', blur: 0, offsetX: 0, offsetY: 0 },
  },
  {
    id: 'outline',
    labelEn: 'Outline',
    descriptionEn: 'Bold outline — classic YouTube style',
    outline: { enabled: true, color: '#000000', width: 3 },
    shadow: { enabled: false, color: '#000000', blur: 0, offsetX: 0, offsetY: 0 },
  },
  {
    id: 'shadow',
    labelEn: 'Shadow',
    descriptionEn: 'Drop shadow for depth',
    outline: { enabled: false, color: '#000000', width: 0 },
    shadow: { enabled: true, color: '#000000', blur: 6, offsetX: 3, offsetY: 3 },
  },
  {
    id: 'outline-shadow',
    labelEn: 'Outline + Shadow',
    descriptionEn: 'Maximum readability — outline with shadow',
    outline: { enabled: true, color: '#000000', width: 3 },
    shadow: { enabled: true, color: '#000000', blur: 4, offsetX: 2, offsetY: 2 },
  },
  {
    id: 'glow',
    labelEn: 'Glow',
    descriptionEn: 'Luminous glow around text',
    outline: { enabled: false, color: '#000000', width: 0 },
    shadow: { enabled: true, color: '#FFFFFF', blur: 12, offsetX: 0, offsetY: 0 },
  },
];

export function getTextEffectPreset(id: TextEffectPresetId): TextEffectPreset | undefined {
  return TEXT_EFFECT_PRESETS.find((p) => p.id === id);
}
