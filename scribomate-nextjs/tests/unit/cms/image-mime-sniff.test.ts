/**
 * Unit tests for the magic-byte MIME sniffer (B3 security fix).
 *
 * @since Story ch02 security fix B3
 */

import { describe, it, expect } from 'vitest';
import { sniffImageMime } from '@/lib/cms/image-mime-sniff';

describe('sniffImageMime', () => {
  it('detects JPEG from FF D8 FF header', () => {
    const buf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
    expect(sniffImageMime(buf)).toBe('image/jpeg');
  });

  it('detects PNG from 8-byte signature', () => {
    const buf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(sniffImageMime(buf)).toBe('image/png');
  });

  it('detects WebP from RIFF....WEBP header', () => {
    const buf = Buffer.from([
      0x52, 0x49, 0x46, 0x46, // RIFF
      0x00, 0x00, 0x00, 0x00, // size placeholder
      0x57, 0x45, 0x42, 0x50, // WEBP
    ]);
    expect(sniffImageMime(buf)).toBe('image/webp');
  });

  it('returns null for a PDF masquerading as an image', () => {
    const buf = Buffer.from('%PDF-1.4\n');
    expect(sniffImageMime(buf)).toBeNull();
  });

  it('returns null for too-short buffers', () => {
    expect(sniffImageMime(Buffer.alloc(0))).toBeNull();
    expect(sniffImageMime(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(sniffImageMime(Buffer.from([0x89, 0x50, 0x4e]))).toBeNull();
  });

  it('returns null for RIFF headers that are not WebP', () => {
    // WAV shares the RIFF prefix but has WAVE at offset 8.
    const wavHeader = Buffer.from([
      0x52, 0x49, 0x46, 0x46,
      0x00, 0x00, 0x00, 0x00,
      0x57, 0x41, 0x56, 0x45,
    ]);
    expect(sniffImageMime(wavHeader)).toBeNull();
  });

  it('does not confuse JPEG with arbitrary FF leading byte', () => {
    expect(sniffImageMime(Buffer.from([0xff, 0x00, 0x00, 0x00]))).toBeNull();
  });
});
