/**
 * Tests for EPUB Image Customization (applyImageCustomization)
 *
 * Tests server-side image processing for zoom + focal point.
 * Zoom range: 100-300% (100% = cover/no-op, >100% = crop in).
 *
 * @since EPUB Image Customization v1.0
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';

// Mock sharp before import
const mockExtract = vi.fn().mockReturnThis();
const mockToBuffer = vi.fn().mockResolvedValue(Buffer.from('processed'));
const mockMetadata = vi.fn().mockResolvedValue({ width: 1000, height: 800 });

const mockSharp = vi.fn().mockReturnValue({
  metadata: mockMetadata,
  extract: mockExtract,
  toBuffer: mockToBuffer,
});

vi.mock('sharp', () => ({
  default: mockSharp,
}));

// Import after mock
const { applyImageCustomization } = await import(
  '@/lib/services/epub/epubExport.service'
);

beforeEach(() => {
  vi.clearAllMocks();
  mockExtract.mockReturnThis();
  mockToBuffer.mockResolvedValue(Buffer.from('processed'));
  mockMetadata.mockResolvedValue({ width: 1000, height: 800 });
});

describe('applyImageCustomization', () => {
  const testBuffer = Buffer.from('test-image');

  test('no-op when zoom is 100 (default)', async () => {
    const result = await applyImageCustomization(testBuffer, { imageZoom: 100 });
    expect(result).toBe(testBuffer); // Same buffer returned
    expect(mockSharp).not.toHaveBeenCalled();
  });

  test('no-op when zoom is undefined', async () => {
    const result = await applyImageCustomization(testBuffer, {});
    expect(result).toBe(testBuffer);
  });

  test('zoom > 100 calls extract (crop)', async () => {
    await applyImageCustomization(testBuffer, { imageZoom: 200 });

    // Should call metadata to get dimensions
    expect(mockMetadata).toHaveBeenCalled();
    // Should call extract for cropping
    expect(mockExtract).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 500,  // 1000 * (100/200)
        height: 400, // 800 * (100/200)
      })
    );
  });

  test('zoom > 100 positions crop by focal point', async () => {
    await applyImageCustomization(testBuffer, {
      imageZoom: 200,
      focalPoint: { x: 0, y: 0 }, // top-left
    });

    expect(mockExtract).toHaveBeenCalledWith(
      expect.objectContaining({
        left: 0,
        top: 0,
      })
    );
  });

  test('zoom > 100 clamps crop to image bounds', async () => {
    await applyImageCustomization(testBuffer, {
      imageZoom: 200,
      focalPoint: { x: 100, y: 100 }, // bottom-right
    });

    const extractCall = mockExtract.mock.calls[0][0];
    // Should be clamped so crop doesn't go out of bounds
    expect(extractCall.left).toBeLessThanOrEqual(1000 - extractCall.width);
    expect(extractCall.top).toBeLessThanOrEqual(800 - extractCall.height);
  });

  test('uses center focal point by default', async () => {
    await applyImageCustomization(testBuffer, { imageZoom: 200 });

    const extractCall = mockExtract.mock.calls[0][0];
    // Center focal point (50, 50) on 1000x800 with 500x400 crop:
    // left = (0.5 * 1000) - 250 = 250, top = (0.5 * 800) - 200 = 200
    expect(extractCall.left).toBe(250);
    expect(extractCall.top).toBe(200);
  });

  test('zoom 300 crops to one-third viewport', async () => {
    await applyImageCustomization(testBuffer, { imageZoom: 300 });

    expect(mockExtract).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 333,  // Math.round(1000 * (100/300))
        height: 267, // Math.round(800 * (100/300))
      })
    );
  });
});
