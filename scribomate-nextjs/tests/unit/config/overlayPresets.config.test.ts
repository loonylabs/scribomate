/**
 * Tests for overlay presets configuration
 */

import { describe, it, expect } from 'vitest';
import {
  OVERLAY_PRESETS,
  drawOverlayPreset,
  getOverlayPreset,
  type OverlayPresetId,
} from '@/lib/config/thumbnail/overlayPresets.config';

describe('overlayPresets.config', () => {
  describe('OVERLAY_PRESETS', () => {
    it('should have 10 presets', () => {
      expect(OVERLAY_PRESETS).toHaveLength(10);
    });

    it('should have unique IDs', () => {
      const ids = OVERLAY_PRESETS.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('should have required fields on each preset', () => {
      for (const preset of OVERLAY_PRESETS) {
        expect(preset.id).toBeTruthy();
        expect(preset.labelEn).toBeTruthy();
        expect(preset.descriptionEn).toBeTruthy();
        expect(preset.textPosition).toBeTruthy();
        expect(['left', 'center', 'right']).toContain(preset.textAlign);
        expect(preset.defaults).toBeDefined();
        expect(preset.defaults.overlayColor).toMatch(/^#/);
        expect(preset.defaults.titleColor).toMatch(/^#/);
        expect(preset.defaults.subtitleColor).toMatch(/^#/);
        expect(preset.defaults.overlayOpacity).toBeGreaterThanOrEqual(0);
        expect(preset.defaults.overlayOpacity).toBeLessThanOrEqual(1);
      }
    });

    it('should contain expected preset IDs', () => {
      const ids = OVERLAY_PRESETS.map((p) => p.id);
      expect(ids).toContain('bottom-bar');
      expect(ids).toContain('top-banner');
      expect(ids).toContain('diagonal-split');
      expect(ids).toContain('side-panel-left');
      expect(ids).toContain('side-panel-right');
      expect(ids).toContain('cinematic-fade');
      expect(ids).toContain('full-darken');
      expect(ids).toContain('vignette');
      expect(ids).toContain('left-fade');
      expect(ids).toContain('trapezoid-bottom');
    });

    it('should have consistent text position with layout', () => {
      // Side panels should use their respective side
      const leftPanel = getOverlayPreset('side-panel-left');
      expect(leftPanel?.textPosition).toContain('left');
      expect(leftPanel?.textAlign).toBe('left');

      const rightPanel = getOverlayPreset('side-panel-right');
      expect(rightPanel?.textPosition).toContain('right');
      expect(rightPanel?.textAlign).toBe('right');

      // Bottom presets should position text at bottom
      const bottomBar = getOverlayPreset('bottom-bar');
      expect(bottomBar?.textPosition).toContain('bottom');

      // Center presets should center text
      const fullDarken = getOverlayPreset('full-darken');
      expect(fullDarken?.textPosition).toBe('middle-center');
      expect(fullDarken?.textAlign).toBe('center');
    });
  });

  describe('getOverlayPreset', () => {
    it('should return preset by ID', () => {
      const preset = getOverlayPreset('bottom-bar');
      expect(preset).toBeDefined();
      expect(preset?.id).toBe('bottom-bar');
    });

    it('should return undefined for unknown ID', () => {
      expect(getOverlayPreset('nonexistent' as OverlayPresetId)).toBeUndefined();
    });
  });

  describe('drawOverlayPreset', () => {
    function createMockContext() {
      const calls: Array<{ method: string; args: unknown[] }> = [];
      return {
        calls,
        save: (...args: unknown[]) => calls.push({ method: 'save', args }),
        restore: (...args: unknown[]) => calls.push({ method: 'restore', args }),
        fillRect: (...args: unknown[]) => calls.push({ method: 'fillRect', args }),
        fill: (...args: unknown[]) => calls.push({ method: 'fill', args }),
        beginPath: (...args: unknown[]) => calls.push({ method: 'beginPath', args }),
        moveTo: (...args: unknown[]) => calls.push({ method: 'moveTo', args }),
        lineTo: (...args: unknown[]) => calls.push({ method: 'lineTo', args }),
        closePath: (...args: unknown[]) => calls.push({ method: 'closePath', args }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        globalAlpha: 1,
        fillStyle: '',
      } as unknown as CanvasRenderingContext2D;
    }

    const allPresetIds: OverlayPresetId[] = OVERLAY_PRESETS.map((p) => p.id);

    it.each(allPresetIds)('should draw %s without throwing', (presetId) => {
      const ctx = createMockContext();
      expect(() => {
        drawOverlayPreset(ctx, presetId, '#000000', 0.5, 1280, 720);
      }).not.toThrow();
    });

    it('should call save/restore for proper state management', () => {
      const ctx = createMockContext();
      drawOverlayPreset(ctx, 'bottom-bar', '#FF0000', 0.7, 1280, 720);
      const methods = (ctx as unknown as { calls: Array<{ method: string }> }).calls.map((c) => c.method);
      expect(methods[0]).toBe('save');
      expect(methods[methods.length - 1]).toBe('restore');
    });

    it('should set globalAlpha from opacity parameter', () => {
      const ctx = createMockContext();
      drawOverlayPreset(ctx, 'bottom-bar', '#000000', 0.3, 1280, 720);
      expect(ctx.globalAlpha).toBe(0.3);
    });
  });
});
