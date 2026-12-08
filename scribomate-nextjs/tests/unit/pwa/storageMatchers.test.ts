import { describe, it, expect } from 'vitest';
import {
  isSupabaseStorageObjectUrl,
  isMiraCardStorageUrl,
} from '@/lib/pwa/storageMatchers';

const u = (s: string) => new URL(s);

// Real-world consumer URLs of the broad Supabase-Storage matcher (from the
// audit): #1 Mira, #2 adventure music, #3 export-studio refs, #5 CMS featured,
// #6 CMS blog, #7 illustration style refs, #8 voice preview.
const MIRA_PROD = u(
  'https://abc.supabase.co/storage/v1/object/sign/mira-cards-images/cards/hero-village-girl-selma.webp?token=xyz',
);
const MIRA_PITCH = u(
  'https://abc.supabase.co/storage/v1/object/sign/mira-cards-images/pitches/lina-dragon-laugh.webp?token=xyz',
);
const MIRA_LOCAL = u(
  'http://127.0.0.1:54321/storage/v1/object/sign/mira-cards-images/cards/hero-fox-filu.webp?token=xyz',
);
const ADVENTURE_MUSIC = u(
  'https://abc.supabase.co/storage/v1/object/public/adventure-music/calm-forest.mp3',
);
const EXPORT_REF = u(
  'https://abc.supabase.co/storage/v1/object/sign/illustration-refs/style-1.webp?token=xyz',
);
const CMS_FEATURED = u(
  'https://abc.supabase.co/storage/v1/object/public/featured-book-assets/cover-42.webp',
);
const CMS_BLOG = u(
  'https://abc.supabase.co/storage/v1/object/public/cms-blog-assets/hero.webp',
);
const VOICE_PREVIEW = u(
  'https://abc.supabase.co/storage/v1/object/sign/voice-samples/sample.mp3?token=xyz',
);
const GDRIVE = u('https://www.googleapis.com/drive/v3/files/abc?alt=media');
const NON_STORAGE_SUPABASE = u('https://abc.supabase.co/rest/v1/cnt_books?select=*');

describe('isSupabaseStorageObjectUrl (broad matcher)', () => {
  it.each([
    ['mira prod', MIRA_PROD],
    ['mira local dev', MIRA_LOCAL],
    ['adventure music', ADVENTURE_MUSIC],
    ['export ref', EXPORT_REF],
    ['cms featured', CMS_FEATURED],
    ['cms blog', CMS_BLOG],
    ['voice preview', VOICE_PREVIEW],
  ])('matches %s', (_label, url) => {
    expect(isSupabaseStorageObjectUrl(url)).toBe(true);
  });

  it.each([
    ['google drive (non-supabase host)', GDRIVE],
    ['supabase non-storage (rest api)', NON_STORAGE_SUPABASE],
  ])('does NOT match %s', (_label, url) => {
    expect(isSupabaseStorageObjectUrl(url)).toBe(false);
  });
});

describe('isMiraCardStorageUrl (narrow matcher — isolation guarantee)', () => {
  it.each([
    ['mira card prod', MIRA_PROD],
    ['mira pitch prod', MIRA_PITCH],
    ['mira local dev', MIRA_LOCAL],
  ])('matches %s', (_label, url) => {
    expect(isMiraCardStorageUrl(url)).toBe(true);
  });

  // The whole point of the split: the OTHER 7 storage consumers must NOT be
  // captured by the Mira matcher, or the statuses:[200] change would wrongly
  // stop caching their opaque (status-0) responses.
  it.each([
    ['adventure music', ADVENTURE_MUSIC],
    ['export ref', EXPORT_REF],
    ['cms featured', CMS_FEATURED],
    ['cms blog', CMS_BLOG],
    ['voice preview', VOICE_PREVIEW],
    ['google drive', GDRIVE],
    ['supabase rest api', NON_STORAGE_SUPABASE],
  ])('does NOT match %s', (_label, url) => {
    expect(isMiraCardStorageUrl(url)).toBe(false);
  });

  it('is a strict subset of the broad matcher', () => {
    // Every Mira URL the narrow matcher accepts must also pass the broad one.
    for (const url of [MIRA_PROD, MIRA_PITCH, MIRA_LOCAL]) {
      expect(isMiraCardStorageUrl(url)).toBe(true);
      expect(isSupabaseStorageObjectUrl(url)).toBe(true);
    }
  });
});
