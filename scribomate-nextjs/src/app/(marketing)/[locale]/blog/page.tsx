/**
 * /blog (DE) and /en/blog (EN) — public blog overview page.
 *
 * Server-rendered (ISR every 5 min). Lists published posts for the URL-locale
 * (no longer hardcoded to DE — Phase 2 migration).
 *
 * @since Blog CMS
 * @updated i18n: Locale comes from URL `[locale]` segment.
 */

import type { Metadata } from 'next';
import { CacheAwareLink } from '@/components/pwa/CacheAwareLink';
import { notFound } from 'next/navigation';
import { getAdminClient } from '@/lib/supabase/admin';
import { CmsBlogRepository } from '@/repositories/cms-blog.repository';
import { BlogPostCard } from '@/components/Blog/BlogPostCard';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import {
  buildBlogPostPath,
  getBlogCategoryViewsForLocale,
} from '@/lib/config/blog-categories.config';
import type { BlogLocale } from '@/lib/types/cms-blog.types';
import { isValidLocale } from '@/lib/i18n/locale';
import { absoluteUrl, buildAlternates, ogLocale, SITE_URL } from '@/lib/seo/hreflang';
import { getServerT } from '@/lib/i18n/server';
import { localizedHref } from '@/lib/i18n/locale';

export const revalidate = 300;

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) return {};

  const t = await getServerT(rawLocale);
  const alternates = buildAlternates({
    pathDe: '/blog',
    pathEn: '/en/blog',
    currentLocale: rawLocale,
  });

  const title = t('blog.index.meta.title', 'Blog — Scribomate');
  const description = t(
    'blog.index.meta.description',
    rawLocale === 'de'
      ? 'Tipps, Anleitungen und Inspiration rund um personalisierte Kinderbücher, Gutenachtgeschichten und kreatives Schreiben mit KI.'
      : "Tips, guides and inspiration around personalized children's books, bedtime stories and AI-powered writing.",
  );

  const rssPath = rawLocale === 'de' ? '/blog/rss.xml' : '/en/blog/rss.xml';

  return {
    title,
    description,
    alternates: {
      canonical: alternates.canonical,
      languages: alternates.languages,
      types: {
        'application/rss+xml': absoluteUrl(rssPath),
      },
    },
    openGraph: {
      title: 'Scribomate Blog',
      description,
      type: 'website',
      url: alternates.canonical,
      siteName: 'Scribomate',
      locale: ogLocale(rawLocale),
    },
  };
}

export default async function BlogIndexPage({ params }: Props) {
  const { locale: rawLocale } = await params;
  if (!isValidLocale(rawLocale)) notFound();
  const locale: BlogLocale = rawLocale;

  const adminClient = getAdminClient();
  const repo = new CmsBlogRepository(adminClient);
  const posts = await repo.loadPublished(locale, 50);

  const categoryViews = getBlogCategoryViewsForLocale(locale);
  const t = await getServerT(rawLocale);

  return (
    <ScreenLayout>
      <div className="container mx-auto px-6 py-12 max-w-6xl relative z-10">
        <header className="mb-8">
          <h1 className="text-4xl sm:text-5xl font-bold bg-gradient-to-r from-emerald-500 via-cyan-500 to-blue-500 bg-clip-text text-transparent mb-3">
            {t('blog.index.headline', 'Scribomate Blog')}
          </h1>
          <p className="text-lg text-text-secondary max-w-2xl">
            {t(
              'blog.index.subheadline',
              locale === 'de'
                ? 'Anleitungen, Inspiration und Hintergrundwissen rund um personalisierte Kinderbücher, Gutenachtgeschichten und kreatives Schreiben mit KI.'
                : "Guides, inspiration and background knowledge around personalized children's books, bedtime stories and creative writing with AI.",
            )}
          </p>
        </header>

        <nav aria-label={t('blog.index.categoriesLabel', 'Categories')} className="mb-10 flex flex-wrap gap-2">
          {categoryViews.map((cat) => (
            <CacheAwareLink
              key={cat.id}
              href={localizedHref(`/blog/${cat.slug}`, locale)}
              className="text-sm px-4 py-2 rounded-full bg-panel border border-border hover:border-primary hover:bg-primary/5 hover:text-primary transition-colors"
            >
              {cat.name}
            </CacheAwareLink>
          ))}
        </nav>

        {posts.length === 0 ? (
          <div className="text-center py-16 rounded-2xl border border-dashed border-border">
            <p className="text-text-muted">
              {t(
                'blog.index.empty',
                locale === 'de' ? 'Demnächst die ersten Artikel.' : 'First articles coming soon.',
              )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {posts.map((post) => (
              <BlogPostCard key={post.id} post={post} locale={locale} />
            ))}
          </div>
        )}

        <BlogJsonLd posts={posts} locale={locale} />
      </div>
    </ScreenLayout>
  );
}

function BlogJsonLd({
  posts,
  locale,
}: {
  posts: { slug: string; category: string; title: string; publishedAt: string | null; excerpt: string | null }[];
  locale: BlogLocale;
}) {
  const blogIndexUrl = locale === 'de' ? `${SITE_URL}/blog` : `${SITE_URL}/en/blog`;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'Scribomate Blog',
    inLanguage: locale === 'de' ? 'de-DE' : 'en-US',
    url: blogIndexUrl,
    publisher: {
      '@type': 'Organization',
      name: 'Scribomate',
      url: SITE_URL,
    },
    blogPost: posts.slice(0, 20).map((p) => ({
      '@type': 'BlogPosting',
      headline: p.title,
      url: `${SITE_URL}${buildBlogPostPath(p.category as never, p.slug, locale)}`,
      datePublished: p.publishedAt || undefined,
      description: p.excerpt || undefined,
      inLanguage: locale === 'de' ? 'de-DE' : 'en-US',
    })),
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}
