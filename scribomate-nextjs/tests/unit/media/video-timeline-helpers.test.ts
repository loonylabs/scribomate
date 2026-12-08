// tests/unit/media/video-timeline-helpers.test.ts

import { describe, it, expect } from 'vitest';
import {
  findVideoClipsInBookData,
  removeVideoClipsFromBookData,
} from '@/lib/api/mediaClipHelpers';

// =============================================================================
// Test data
// =============================================================================

const FILE_ID = 'abc123GDriveFileId';
const OTHER_FILE_ID = 'xyz789OtherFileId';
const PROXY_URL = `http://127.0.0.1:3000/api/storage/proxy?id=${FILE_ID}&provider=google_drive`;
const OTHER_PROXY_URL = `http://127.0.0.1:3000/api/storage/proxy?id=${OTHER_FILE_ID}&provider=google_drive`;

function makeBookData(clips: any[], localeClips?: Record<string, any[]>) {
  const bookData: Record<string, any> = {
    illustration: {
      momentLayout: {
        timeline: { clips },
      },
    },
  };
  if (localeClips) {
    bookData.illustration.momentLayout.timelineByLocale = {};
    for (const [locale, lClips] of Object.entries(localeClips)) {
      bookData.illustration.momentLayout.timelineByLocale[locale] = { clips: lClips };
    }
  }
  return bookData;
}

function makeVideoClip(id: string, videoUrl: string) {
  return {
    id,
    type: 'video',
    videoUrl,
    momentId: 'moment-1',
    sectionId: 'section-1',
    startTime: 0,
    endTime: 10,
  };
}

function makeImageClip(id: string) {
  return {
    id,
    type: 'image',
    momentId: 'moment-1',
    sectionId: 'section-1',
    startTime: 0,
    endTime: 5,
  };
}

// =============================================================================
// findVideoClipsInBookData
// =============================================================================

describe('findVideoClipsInBookData', () => {
  it('should return empty array for book with no timeline', () => {
    const result = findVideoClipsInBookData({}, FILE_ID);
    expect(result).toEqual([]);
  });

  it('should return empty array for book with no momentLayout', () => {
    const result = findVideoClipsInBookData({ illustration: {} }, FILE_ID);
    expect(result).toEqual([]);
  });

  it('should return empty array for empty clips', () => {
    const bookData = makeBookData([]);
    const result = findVideoClipsInBookData(bookData, FILE_ID);
    expect(result).toEqual([]);
  });

  it('should find a matching video clip', () => {
    const bookData = makeBookData([makeVideoClip('clip-1', PROXY_URL)]);
    const result = findVideoClipsInBookData(bookData, FILE_ID);
    expect(result).toEqual(['clip-1']);
  });

  it('should not find non-matching video clips', () => {
    const bookData = makeBookData([makeVideoClip('clip-1', OTHER_PROXY_URL)]);
    const result = findVideoClipsInBookData(bookData, FILE_ID);
    expect(result).toEqual([]);
  });

  it('should ignore image clips', () => {
    const bookData = makeBookData([
      makeImageClip('img-1'),
      makeVideoClip('clip-1', PROXY_URL),
    ]);
    const result = findVideoClipsInBookData(bookData, FILE_ID);
    expect(result).toEqual(['clip-1']);
  });

  it('should find multiple matching clips', () => {
    const bookData = makeBookData([
      makeVideoClip('clip-1', PROXY_URL),
      makeVideoClip('clip-2', OTHER_PROXY_URL),
      makeVideoClip('clip-3', PROXY_URL),
    ]);
    const result = findVideoClipsInBookData(bookData, FILE_ID);
    expect(result).toEqual(['clip-1', 'clip-3']);
  });

  it('should search timelineByLocale', () => {
    const bookData = makeBookData([], {
      en: [makeVideoClip('clip-en', PROXY_URL)],
      de: [makeVideoClip('clip-de', OTHER_PROXY_URL)],
    });
    const result = findVideoClipsInBookData(bookData, FILE_ID);
    expect(result).toEqual(['clip-en']);
  });

  it('should search both main timeline and locale timelines', () => {
    const bookData = makeBookData(
      [makeVideoClip('clip-main', PROXY_URL)],
      { en: [makeVideoClip('clip-en', PROXY_URL)] }
    );
    const result = findVideoClipsInBookData(bookData, FILE_ID);
    expect(result).toEqual(['clip-main', 'clip-en']);
  });

  it('should handle clips without videoUrl gracefully', () => {
    const bookData = makeBookData([
      { id: 'clip-no-url', type: 'video', momentId: 'm1', sectionId: 's1' },
    ]);
    const result = findVideoClipsInBookData(bookData, FILE_ID);
    expect(result).toEqual([]);
  });

  it('should handle malformed proxy URLs gracefully', () => {
    const bookData = makeBookData([
      makeVideoClip('clip-bad', 'not-a-valid-url'),
    ]);
    const result = findVideoClipsInBookData(bookData, FILE_ID);
    expect(result).toEqual([]);
  });
});

// =============================================================================
// removeVideoClipsFromBookData
// =============================================================================

describe('removeVideoClipsFromBookData', () => {
  it('should return null for book with no timeline', () => {
    const result = removeVideoClipsFromBookData({}, new Set(['clip-1']));
    expect(result).toBeNull();
  });

  it('should return null if no clips match', () => {
    const bookData = makeBookData([makeVideoClip('clip-1', PROXY_URL)]);
    const result = removeVideoClipsFromBookData(bookData, new Set(['clip-nonexistent']));
    expect(result).toBeNull();
  });

  it('should remove matching clip from main timeline', () => {
    const bookData = makeBookData([
      makeVideoClip('clip-1', PROXY_URL),
      makeImageClip('img-1'),
    ]);
    const result = removeVideoClipsFromBookData(bookData, new Set(['clip-1']));
    expect(result).not.toBeNull();
    expect(result!.illustration.momentLayout.timeline.clips).toHaveLength(1);
    expect(result!.illustration.momentLayout.timeline.clips[0].id).toBe('img-1');
  });

  it('should remove matching clip from locale timeline', () => {
    const bookData = makeBookData([], {
      en: [makeVideoClip('clip-en', PROXY_URL), makeImageClip('img-en')],
    });
    const result = removeVideoClipsFromBookData(bookData, new Set(['clip-en']));
    expect(result).not.toBeNull();
    expect(result!.illustration.momentLayout.timelineByLocale.en.clips).toHaveLength(1);
    expect(result!.illustration.momentLayout.timelineByLocale.en.clips[0].id).toBe('img-en');
  });

  it('should remove clips from both main and locale timelines', () => {
    const bookData = makeBookData(
      [makeVideoClip('clip-main', PROXY_URL)],
      { de: [makeVideoClip('clip-de', PROXY_URL), makeImageClip('img-de')] }
    );
    const result = removeVideoClipsFromBookData(bookData, new Set(['clip-main', 'clip-de']));
    expect(result).not.toBeNull();
    expect(result!.illustration.momentLayout.timeline.clips).toHaveLength(0);
    expect(result!.illustration.momentLayout.timelineByLocale.de.clips).toHaveLength(1);
  });

  it('should not mutate original bookData', () => {
    const bookData = makeBookData([
      makeVideoClip('clip-1', PROXY_URL),
      makeImageClip('img-1'),
    ]);
    const originalClipCount = bookData.illustration.momentLayout.timeline.clips.length;
    removeVideoClipsFromBookData(bookData, new Set(['clip-1']));
    expect(bookData.illustration.momentLayout.timeline.clips).toHaveLength(originalClipCount);
  });

  it('should preserve other bookData fields', () => {
    const bookData = {
      ...makeBookData([makeVideoClip('clip-1', PROXY_URL)]),
      book: { title: 'Test Book' },
      ui: { theme: 'dark' },
    };
    const result = removeVideoClipsFromBookData(bookData, new Set(['clip-1']));
    expect(result).not.toBeNull();
    expect(result!.book).toEqual({ title: 'Test Book' });
    expect(result!.ui).toEqual({ theme: 'dark' });
  });

  it('should handle removing all clips', () => {
    const bookData = makeBookData([makeVideoClip('clip-1', PROXY_URL)]);
    const result = removeVideoClipsFromBookData(bookData, new Set(['clip-1']));
    expect(result).not.toBeNull();
    expect(result!.illustration.momentLayout.timeline.clips).toHaveLength(0);
  });

  it('should leave unaffected locale timelines unchanged', () => {
    const bookData = makeBookData([], {
      en: [makeVideoClip('clip-en', PROXY_URL)],
      de: [makeImageClip('img-de')],
    });
    const result = removeVideoClipsFromBookData(bookData, new Set(['clip-en']));
    expect(result).not.toBeNull();
    expect(result!.illustration.momentLayout.timelineByLocale.en.clips).toHaveLength(0);
    expect(result!.illustration.momentLayout.timelineByLocale.de.clips).toHaveLength(1);
  });
});
