/**
 * Shared timeline-clip helpers used by the media delete + delete-preview
 * routes. Lives outside `src/app/api/.../route.ts` because Next.js 16
 * rejects non-handler exports from route files.
 *
 * Three functions:
 *   - findVideoClipsInBookData → ids of video clips referencing a fileId
 *   - findAudioClipsInBookData → ids of SFX clips referencing a fileId
 *   - removeVideoClipsFromBookData → strip clips by id, return new book_data
 *     (or null when nothing changed)
 *   - removeAudioClipsFromBookData → SFX-variant of the same
 *
 * extractFileIdFromProxyUrl is shared between all four.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TimelineClip = Record<string, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BookData = Record<string, any>;

export function extractFileIdFromProxyUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.searchParams.get('id');
  } catch {
    return null;
  }
}

function collectClipIds(
  bookData: BookData,
  predicate: (clip: TimelineClip) => boolean,
): string[] {
  const clipIds: string[] = [];
  const illustration = bookData?.illustration;
  if (!illustration?.momentLayout) return clipIds;
  const layout = illustration.momentLayout;

  const searchClips = (clips: TimelineClip[]) => {
    for (const clip of clips) {
      if (predicate(clip)) clipIds.push(clip.id);
    }
  };

  if (layout.timeline?.clips) searchClips(layout.timeline.clips);

  if (layout.timelineByLocale) {
    for (const localeTimeline of Object.values(layout.timelineByLocale) as TimelineClip[]) {
      if (localeTimeline?.clips) searchClips(localeTimeline.clips);
    }
  }

  return clipIds;
}

export function findVideoClipsInBookData(bookData: BookData, fileId: string): string[] {
  return collectClipIds(bookData, (clip) => {
    if (clip.type !== 'video' || !clip.videoUrl) return false;
    return extractFileIdFromProxyUrl(clip.videoUrl) === fileId;
  });
}

export function findAudioClipsInBookData(bookData: BookData, fileId: string): string[] {
  return collectClipIds(bookData, (clip) => {
    if (clip.type !== 'sfx' || !clip.sfxUrl) return false;
    return extractFileIdFromProxyUrl(clip.sfxUrl) === fileId;
  });
}

function removeClipsFromBookData(
  bookData: BookData,
  clipIds: Set<string>,
): BookData | null {
  const illustration = bookData?.illustration;
  if (!illustration?.momentLayout) return null;

  let changed = false;
  const layout = { ...illustration.momentLayout };

  if (layout.timeline?.clips) {
    const before = layout.timeline.clips.length;
    const filtered = layout.timeline.clips.filter(
      (clip: TimelineClip) => !clipIds.has(clip.id),
    );
    if (filtered.length !== before) {
      layout.timeline = { ...layout.timeline, clips: filtered };
      changed = true;
    }
  }

  if (layout.timelineByLocale) {
    const updatedLocales: Record<string, TimelineClip> = {};
    for (const [locale, localeTimeline] of Object.entries(layout.timelineByLocale) as [
      string,
      TimelineClip,
    ][]) {
      if (!localeTimeline?.clips) {
        updatedLocales[locale] = localeTimeline;
        continue;
      }
      const before = localeTimeline.clips.length;
      const filtered = localeTimeline.clips.filter(
        (clip: TimelineClip) => !clipIds.has(clip.id),
      );
      if (filtered.length !== before) {
        updatedLocales[locale] = { ...localeTimeline, clips: filtered };
        changed = true;
      } else {
        updatedLocales[locale] = localeTimeline;
      }
    }
    if (changed) layout.timelineByLocale = updatedLocales;
  }

  if (!changed) return null;
  return {
    ...bookData,
    illustration: {
      ...illustration,
      momentLayout: layout,
    },
  };
}

export function removeVideoClipsFromBookData(
  bookData: BookData,
  clipIds: Set<string>,
): BookData | null {
  return removeClipsFromBookData(bookData, clipIds);
}

export function removeAudioClipsFromBookData(
  bookData: BookData,
  clipIds: Set<string>,
): BookData | null {
  return removeClipsFromBookData(bookData, clipIds);
}
