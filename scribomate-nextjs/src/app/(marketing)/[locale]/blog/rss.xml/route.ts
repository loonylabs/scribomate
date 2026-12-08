/**
 * RSS 2.0 feed for the Scribomate blog (locale-aware via URL prefix).
 *
 *   GET /blog/rss.xml         — DE feed
 *   GET /en/blog/rss.xml      — EN feed
 *
 * Powers newsletter automation (Mailchimp/Brevo can subscribe) and feed-reader
 * subscriptions.
 *
 * @since Blog CMS
 * @updated i18n: split per locale via URL `[locale]` segment.
 */

import type { NextRequest } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { CmsBlogRepository } from '@/repositories/cms-blog.repository';
import { logger } from '@/lib/logging';
import type { BlogLocale, CmsBlogPostListItem } from '@/lib/types/cms-blog.types';
import { buildBlogPostPath } from '@/lib/config/blog-categories.config';
import { isValidLocale } from '@/lib/i18n/locale';
import { absoluteUrl, SITE_URL } from '@/lib/seo/hreflang';

const FEED_LIMIT = 50;

const FEED_META: Record<BlogLocale, { title: string; description: string }> = {
  de: {
    title: 'Scribomate Blog',
    description:
      'Tipps, Anleitungen und Inspiration rund um personalisierte Kinderbücher, Gutenachtgeschichten und kreatives Schreiben mit KI.',
  },
  en: {
    title: 'Scribomate Blog',
    description:
      "Tips, guides and inspiration around personalized children's books, bedtime stories and AI-powered writing.",
  },
};

interface Params {
  params: Promise<{ locale: string }>;
}

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const { locale: rawLocale } = await params;
    if (!isValidLocale(rawLocale)) {
      return new Response('Not found', { status: 404 });
    }
    const locale: BlogLocale = rawLocale;

    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);
    const posts = await repo.loadPublished(locale, FEED_LIMIT);

    const xml = buildRssXml(posts, locale);

    return new Response(xml, {
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1800',
      },
    });
  } catch (error) {
    logger.error('[Blog RSS] Failed to build feed', {
      context: 'blog/rss.xml.GET',
      error: error instanceof Error ? error.message : String(error),
    });
    return new Response('Failed to build feed', { status: 500 });
  }
}

function buildRssXml(posts: CmsBlogPostListItem[], locale: BlogLocale): string {
  const meta = FEED_META[locale];
  const feedPath = locale === 'de' ? '/blog/rss.xml' : '/en/blog/rss.xml';
  const blogPath = locale === 'de' ? '/blog' : '/en/blog';
  const feedUrl = absoluteUrl(feedPath);
  const blogUrl = absoluteUrl(blogPath);
  const lang = locale === 'de' ? 'de-DE' : 'en-US';
  const lastBuildDate = new Date().toUTCString();

  const items = posts
    .map((post) => {
      const link = `${SITE_URL}${buildBlogPostPath(post.category, post.slug, locale)}`;
      const pubDate = post.publishedAt
        ? new Date(post.publishedAt).toUTCString()
        : new Date(post.createdAt).toUTCString();

      const categories = post.tags.map((tag) => `    <category>${escapeXml(tag)}</category>`).join('\n');

      return `  <item>
    <title>${escapeXml(post.title)}</title>
    <link>${link}</link>
    <guid isPermaLink="true">${link}</guid>
    <pubDate>${pubDate}</pubDate>
    <description>${escapeXml(post.excerpt || post.title)}</description>
${categories}
  </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xml:lang="${lang}">
<channel>
  <title>${escapeXml(meta.title)}</title>
  <link>${blogUrl}</link>
  <description>${escapeXml(meta.description)}</description>
  <language>${lang}</language>
  <lastBuildDate>${lastBuildDate}</lastBuildDate>
  <atom:link href="${feedUrl}" rel="self" type="application/rss+xml" />
${items}
</channel>
</rss>
`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
