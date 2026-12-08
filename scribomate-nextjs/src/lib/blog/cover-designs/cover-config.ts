/**
 * Blog Cover Generator — Config
 *
 * Hard mapping: category id → cover design + per-locale badge label + accent
 * palette. No runtime configurability — brand-locked.
 *
 * Adding a category requires extending BLOG_COVER_DESIGN below.
 */

import type { BlogCategorySlug } from '@/lib/config/blog-categories.config';
import type { BlogLocale } from '@/lib/types/cms-blog.types';

export type CoverDesignName =
  | 'sternennacht'
  | 'brief'
  | 'notizbuch'
  | 'uhr'
  | 'konstellation';

export interface CoverPalette {
  /** Primary accent — text on light, fill on dark */
  color: string;
  /** Soft tint — pill backgrounds */
  tint: string;
  /** Deep accent — text on tint */
  deep: string;
}

export interface CoverDesignConfig {
  design: CoverDesignName;
  badge: Record<BlogLocale, string>;
  palette: CoverPalette;
}

export const BLOG_COVER_DESIGN: Record<BlogCategorySlug, CoverDesignConfig> = {
  'magie-des-erzaehlens': {
    design: 'sternennacht',
    badge: { de: 'MAGIE', en: 'MAGIC' },
    palette: { color: '#8b5cf6', tint: '#f3e8ff', deep: '#6d28d9' },
  },
  'personalisierte-geschichten': {
    design: 'brief',
    badge: { de: 'PERSONAL', en: 'PERSONAL' },
    palette: { color: '#ff8c42', tint: '#ffedd5', deep: '#9a3412' },
  },
  'selbst-schreiben': {
    design: 'notizbuch',
    badge: { de: 'WERKSTATT', en: 'WORKSHOP' },
    palette: { color: '#1f9e8f', tint: '#d1f7f0', deep: '#1a534e' },
  },
  'wenn-die-zeit-fehlt': {
    design: 'uhr',
    badge: { de: 'KURZ & GUT', en: 'QUICK READ' },
    palette: { color: '#06b6d4', tint: '#cef3fe', deep: '#155e75' },
  },
  'ideen-und-inspiration': {
    design: 'konstellation',
    badge: { de: 'INSPIRATION', en: 'INSPIRATION' },
    palette: { color: '#ec4899', tint: '#fce7f3', deep: '#9d174d' },
  },
};

// Shared canvas tokens
export const COVER_SIZE = { width: 1200, height: 630 } as const;
export const BEIGE = '#f5f2eb';
export const INK_PRIMARY = '#262626';
export const INK_SECONDARY = '#4a4542';
export const INK_MUTED = '#92828d';
export const BORDER = '#c9c2b5';

/** Resolve cover config for a post. */
export function getCoverConfig(category: BlogCategorySlug): CoverDesignConfig {
  return BLOG_COVER_DESIGN[category];
}

/** Suffix for the kicker line under the title — locale-aware "X min". */
export function readingTimeKicker(
  minutes: number | null,
  locale: BlogLocale,
): string {
  if (!minutes) return '';
  return locale === 'de' ? `${minutes} min Lesezeit` : `${minutes} min read`;
}
