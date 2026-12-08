/**
 * Dynamic sitemap generation for SEO.
 * Includes static pages, dynamic channel book pages, and channel overview pages.
 *
 * Locale-aware: every URL is emitted twice (DE + EN) with `alternates.languages`
 * hreflang annotations so Google understands the translation pairing.
 *
 * Channel books are read from `cms_channel_books` (which replaced the earlier
 * is_public/showcase flags); URLs follow the locale-prefix routing.
 */

import type { MetadataRoute } from 'next';
import { getAdminClient } from '@/lib/supabase/admin';
import {
  BLOG_CATEGORIES_LIST,
  buildBlogPostPath,
  type BlogCategorySlug,
} from '@/lib/config/blog-categories.config';
import type { BlogLocale } from '@/lib/types/cms-blog.types';
import { ENABLED_LOCALES, LOCALES } from '@/lib/i18n/locale';
import { absoluteUrl, SITE_URL } from '@/lib/seo/hreflang';

type Languages = NonNullable<MetadataRoute.Sitemap[number]['alternates']>['languages'];

// Sitemaps don't need to be live-fresh — Google polls them periodically.
// 1h ISR caps build-cost when crawlers hit us in bursts.
export const revalidate = 3600;

/**
 * Build the locale-aware URL pair for a Marketing path.
 * `/pricing` (DE) ↔ `/en/pricing` (EN).
 */
function localePair(path: string): { de: string; en: string | null; languages: Languages } {
  const de = absoluteUrl(path);
  const en = absoluteUrl(path === '/' ? '/en' : `/en${path}`);

  // A switched-off language belongs neither in the sitemap nor in the hreflang
  // alternates: its URLs redirect back to the German version via 307, and a
  // sitemap full of redirects is a crawling error, not an offer. `en` is then
  // null; callers omit the entry.
  if (!ENABLED_LOCALES.includes('en')) {
    return { de, en: null, languages: { de, 'x-default': de } };
  }

  return {
    de,
    en,
    languages: {
      de,
      en,
      'x-default': de,
    },
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // ---------------------------------------------------------------------------
  // Static Marketing pages × 2 locales
  // ---------------------------------------------------------------------------
  const staticPaths: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'] }[] = [
    { path: '/', priority: 1, changeFrequency: 'daily' },
    { path: '/pricing', priority: 0.7, changeFrequency: 'monthly' },
    { path: '/faq', priority: 0.5, changeFrequency: 'weekly' },
    { path: '/legal/terms', priority: 0.3, changeFrequency: 'monthly' },
    { path: '/legal/privacy', priority: 0.3, changeFrequency: 'monthly' },
    { path: '/legal/imprint', priority: 0.3, changeFrequency: 'monthly' },
    { path: '/credit-promo', priority: 0.6, changeFrequency: 'weekly' },
    { path: '/channels', priority: 0.8, changeFrequency: 'weekly' },
    { path: '/blog', priority: 0.7, changeFrequency: 'weekly' },
  ];

  const staticPages: MetadataRoute.Sitemap = staticPaths.flatMap(({ path, priority, changeFrequency }) => {
    const { de, en, languages } = localePair(path);
    return [
      {
        url: de,
        lastModified: new Date(),
        changeFrequency,
        priority,
        alternates: { languages },
      },
      ...(en
        ? [
            {
              url: en,
              lastModified: new Date(),
              changeFrequency,
              priority,
              alternates: { languages },
            },
          ]
        : []),
    ];
  });

  const adminClient = getAdminClient();

  // ---------------------------------------------------------------------------
  // Active channels × 2 locales (channel name itself stays language-neutral
  // until cms_channels gets a name_translations column)
  // ---------------------------------------------------------------------------
  const { data: channels } = await adminClient
    .from('cms_channels')
    .select('name')
    .eq('is_active', true)
    .order('display_order');

  const channelPages: MetadataRoute.Sitemap = (channels || []).flatMap((ch) => {
    const path = `/channels/${ch.name}`;
    const { de, en, languages } = localePair(path);
    return [
      { url: de, lastModified: new Date(), changeFrequency: 'weekly' as const, priority: 0.7, alternates: { languages } },
      ...(en
        ? [{ url: en, lastModified: new Date(), changeFrequency: 'weekly' as const, priority: 0.7, alternates: { languages } }]
        : []),
    ];
  });

  // ---------------------------------------------------------------------------
  // Channel books — URL contains `cms_channel_books.locale`, so we only emit
  // the row's own locale. Pair-up via `(channel, slug)` if the same slug exists
  // for multiple locales.
  // ---------------------------------------------------------------------------
  const { data: channelBooks } = await adminClient
    .from('cms_channel_books')
    .select(`
      slug, locale, updated_at,
      channel:cms_channels!inner(name, is_active)
    `)
    .not('slug', 'is', null);

  const filtered = (channelBooks || []).filter((cb: Record<string, unknown>) => {
    const channel = cb.channel as { is_active: boolean } | null;
    return channel?.is_active;
  });

  // Group by (channel, slug) so we can emit hreflang languages when the same
  // slug exists in both locales.
  const groups = new Map<
    string,
    { channelName: string; slug: string; rows: Array<{ locale: BlogLocale; updatedAt: string }> }
  >();
  for (const cb of filtered) {
    const channel = cb.channel as { name: string };
    const slug = cb.slug as string;
    const key = `${channel.name}/${slug}`;
    const entry = groups.get(key);
    const row = { locale: cb.locale as BlogLocale, updatedAt: cb.updated_at as string };
    if (entry) {
      entry.rows.push(row);
    } else {
      groups.set(key, { channelName: channel.name, slug, rows: [row] });
    }
  }

  const bookPages: MetadataRoute.Sitemap = [];
  for (const { channelName, slug, rows } of groups.values()) {
    const langs: Languages = {};
    for (const r of rows) {
      const path = `/channels/${channelName}/${slug}`;
      langs[r.locale] = r.locale === 'de' ? absoluteUrl(path) : absoluteUrl(`/en${path}`);
    }
    // Prefer DE for x-default; if only EN exists, point x-default at EN so
    // Google still has a canonical fallback. Skips entirely when neither —
    // shouldn't happen but keeps the tag well-formed if it ever does.
    langs['x-default'] = langs.de ?? langs.en ?? Object.values(langs)[0];

    for (const r of rows) {
      const path = `/channels/${channelName}/${slug}`;
      const url = r.locale === 'de' ? absoluteUrl(path) : absoluteUrl(`/en${path}`);
      bookPages.push({
        url,
        lastModified: r.updatedAt ? new Date(r.updatedAt) : new Date(),
        changeFrequency: 'weekly',
        priority: 0.8,
        alternates: { languages: langs },
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Blog category pillars × 2 locales (URL contains locale-specific slug)
  // ---------------------------------------------------------------------------
  const blogCategoryPages: MetadataRoute.Sitemap = BLOG_CATEGORIES_LIST.flatMap((cat) => {
    const dePath = `/blog/${cat.slugByLocale.de}`;
    const enPath = `/en/blog/${cat.slugByLocale.en}`;
    const languages: Languages = {
      de: absoluteUrl(dePath),
      en: absoluteUrl(enPath),
      'x-default': absoluteUrl(dePath),
    };
    return [
      {
        url: absoluteUrl(dePath),
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.7,
        alternates: { languages },
      },
      {
        url: absoluteUrl(enPath),
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.7,
        alternates: { languages },
      },
    ];
  });

  // ---------------------------------------------------------------------------
  // Blog posts — group by translation_group_id for hreflang pairing.
  // ---------------------------------------------------------------------------
  const { data: blogPosts } = await adminClient
    .from('cms_blog_posts')
    .select('slug, category, locale, translation_group_id, updated_at')
    .eq('is_published', true);

  const blogGroups = new Map<
    string,
    Array<{ slug: string; category: BlogCategorySlug; locale: BlogLocale; updatedAt: string }>
  >();
  for (const bp of blogPosts || []) {
    const key = bp.translation_group_id as string;
    const row = {
      slug: bp.slug as string,
      category: bp.category as BlogCategorySlug,
      locale: bp.locale as BlogLocale,
      updatedAt: bp.updated_at as string,
    };
    const list = blogGroups.get(key);
    if (list) list.push(row); else blogGroups.set(key, [row]);
  }

  const blogPages: MetadataRoute.Sitemap = [];
  for (const variants of blogGroups.values()) {
    const langs: Languages = {};
    for (const v of variants) {
      langs[v.locale] = absoluteUrl(buildBlogPostPath(v.category, v.slug, v.locale));
    }
    // Prefer DE for x-default; if only EN exists, point x-default at EN so
    // Google still has a canonical fallback. Skips entirely when neither —
    // shouldn't happen but keeps the tag well-formed if it ever does.
    langs['x-default'] = langs.de ?? langs.en ?? Object.values(langs)[0];

    for (const v of variants) {
      blogPages.push({
        url: absoluteUrl(buildBlogPostPath(v.category, v.slug, v.locale)),
        lastModified: v.updatedAt ? new Date(v.updatedAt) : new Date(),
        changeFrequency: 'monthly',
        priority: 0.7,
        alternates: { languages: langs },
      });
    }
  }

  return withoutDisabledLocales([
    ...staticPages,
    ...channelPages,
    ...bookPages,
    ...blogCategoryPages,
    ...blogPages,
  ]);
}

/**
 * Removes URLs of switched-off languages — from the entries themselves and from
 * the hreflang alternates.
 *
 * Deliberately applied at the end and across everything instead of at every
 * producing site: the sitemap keeps growing (channels, channel books, blog
 * categories, blog posts, and the next section will surely come). A rule that
 * every new source has to remember will eventually be forgotten — this filter
 * will not.
 *
 * A sitemap full of redirects is a crawling error, not an offer: the proxy
 * answers `/en/...` with a 307 to the German version.
 */
function withoutDisabledLocales(entries: MetadataRoute.Sitemap): MetadataRoute.Sitemap {
  const disabled = LOCALES.filter((l) => !ENABLED_LOCALES.includes(l));
  if (disabled.length === 0) return entries;

  const belongsToDisabled = (url: string) =>
    disabled.some((l) => {
      const prefix = `${SITE_URL}/${l}`;
      return url === prefix || url.startsWith(`${prefix}/`);
    });

  return entries
    .filter((entry) => !belongsToDisabled(entry.url))
    .map((entry) => {
      const languages = entry.alternates?.languages;
      if (!languages) return entry;

      const kept = Object.fromEntries(
        Object.entries(languages).filter(
          ([key, value]) => !disabled.includes(key as never) && !belongsToDisabled(String(value)),
        ),
      ) as Languages;

      return { ...entry, alternates: { languages: kept } };
    });
}

// Used to silence the "value never used" lint when SITE_URL isn't otherwise
// referenced in this file (currently only via absoluteUrl).
void SITE_URL;
