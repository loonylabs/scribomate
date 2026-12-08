/**
 * Tests for createKaraokeTimestampsMetadata (KAR01)
 *
 * Verifies that the helper produces Stats-only metadata without sections[].
 *
 * @since KAR01
 */

import { describe, it, expect } from 'vitest';
import {
  createKaraokeTimestampsMetadata,
  isKaraokeTimestampsMetadata,
  type ExportJobMetadata,
} from '@/lib/services/exports/exportJobMetadata.types';

describe('createKaraokeTimestampsMetadata', () => {
  it('should create metadata with model, totalWords, sectionCount', () => {
    const metadata = createKaraokeTimestampsMetadata({
      model: 'whisper-large-v3-turbo',
      totalWords: 123,
      sectionCount: 3,
    });

    expect(metadata.karaoke.model).toBe('whisper-large-v3-turbo');
    expect(metadata.karaoke.totalWords).toBe(123);
    expect(metadata.karaoke.sectionCount).toBe(3);
  });

  it('should not include a sections[] property', () => {
    const metadata = createKaraokeTimestampsMetadata({
      model: 'whisper-large-v3-turbo',
      totalWords: 10,
      sectionCount: 2,
    });

    expect(metadata.karaoke).not.toHaveProperty('sections');
  });

  it('should pass type guard isKaraokeTimestampsMetadata', () => {
    const metadata = createKaraokeTimestampsMetadata({
      model: 'x',
      totalWords: 0,
      sectionCount: 0,
    });

    expect(isKaraokeTimestampsMetadata(metadata as ExportJobMetadata)).toBe(true);
  });
});
