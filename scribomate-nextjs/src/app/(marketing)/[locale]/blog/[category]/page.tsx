/**
 * /blog/[category] (DE) and /en/blog/[category] (EN) — public category pillar.
 *
 * Lists all published posts in a topic cluster. The URL locale-prefix
 * determines the locale (Phase 6.1: removed the slug-only resolution hack;
 * URL-Slug must now match the URL-locale or 404 is thrown).
 *
 * Server-rendered (ISR every 5 min). 5 categories × 2 locales × prefix variants
 * are generated via `generateStaticParams` (executed by parent `[locale]`).
 *
 * @since Blog Category Architecture
 * @updated i18n: Locale comes from URL `[locale]` segment.
 */

import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getAdminClient } from '@/lib/supabase/admin';
import { CmsBlogRepository } from '@/repositories/cms-blog.repository';
import { BlogPostCard } from '@/components/Blog/BlogPostCard';
import { BlogBreadcrumbs } from '@/components/Blog/BlogBreadcrumbs';
import { BreadcrumbJsonLd } from '@/components/seo/BreadcrumbJsonLd';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import {
  BLOG_CATEGORY_SLUGS,
  buildBlogPostPath,
  getBlogCategoryView,
  getCategoryByUrlSlugAndLocale,
  type BlogCategorySlug,
} from '@/lib/config/blog-categories.config';
import type { BlogLocale } from '@/lib/types/cms-blog.types';
import { isValidLocale, localizedHref } from '@/lib/i18n/locale';
import { absoluteUrl, buildAlternates, ogLocale, SITE_URL } from '@/lib/seo/hreflang';

export const revalidate = 300;

interface Props {
  params: Promise<{ locale: string; category: string }>;
}

export function generateStaticParams(): { category: string }[] {
  // For each category emit BOTH locale-slugs — covered by the parent
  // `[locale]`-segment, which iterates de/en. Result: 5 × 2 = 10 paths per
  // locale dimension. (Next.js multiplies generateStaticParams across nested
  // dynamic segments.)
  const params: { category: string }[] = [];
  for (const id of BLOG_CATEGORY_SLUGS) {
    const de = getBlogCategoryView(id, 'de');
    const en = getBlogCategoryView(id, 'en');
    params.push({ category: de.slug });
    if (en.slug !== de.slug) params.push({ category: en.slug });
  }
  return params;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, category: urlSlug } = await params;
  if (!isValidLocale(rawLocale)) return { title: 'Not Found | Scribomate' };

  const category = getCategoryByUrlSlugAndLocale(urlSlug, rawLocale);
  if (!category) {
    return { title: 'Not Found | Scribomate' };
  }

  const view = getBlogCategoryView(category.id as BlogCategorySlug, rawLocale);
  const deView = getBlogCategoryView(category.id as BlogCategorySlug, 'de');
  const enView = getBlogCategoryView(category.id as BlogCategorySlug, 'en');

  const alternates = buildAlternates({
    pathDe: `/blog/${deView.slug}`,
    pathEn: `/en/blog/${enView.slug}`,
    currentLocale: rawLocale,
  });

  return {
    title: view.seoTitle,
    description: view.seoDescription,
    alternates,
    openGraph: {
      title: view.seoTitle,
      description: view.seoDescription,
      type: 'website',
      url: alternates.canonical,
      siteName: 'Scribomate',
      locale: ogLocale(rawLocale),
    },
  };
}

export default async function BlogCategoryPage({ params }: Props) {
  const { locale: rawLocale, category: urlSlug } = await params;
  if (!isValidLocale(rawLocale)) notFound();

  // URL-Locale and Slug-Locale must match (DE-slug under /en/ → 404).
  const category = getCategoryByUrlSlugAndLocale(urlSlug, rawLocale);
  if (!category) notFound();

  const locale: BlogLocale = rawLocale;
  const categoryId = category.id as BlogCategorySlug;
  const view = getBlogCategoryView(categoryId, locale);

  const adminClient = getAdminClient();
  const repo = new CmsBlogRepository(adminClient);
  const posts = await repo.loadPublishedByCategory(categoryId, locale, 50);

  const blogIndexLabel = locale === 'de' ? 'Blog' : 'Blog';
  const emptyMsg =
    locale === 'de'
      ? 'Demnächst die ersten Artikel in dieser Rubrik.'
      : 'First articles in this category coming soon.';

  const blogIndexUrl = localizedHref('/blog', locale);
  const pillarUrl = localizedHref(`/blog/${view.slug}`, locale);

  return (
    <ScreenLayout>
      <BreadcrumbJsonLd
        items={[
          { name: 'Scribomate', url: absoluteUrl('/') },
          { name: blogIndexLabel, url: absoluteUrl(blogIndexUrl) },
          { name: view.name, url: absoluteUrl(pillarUrl) },
        ]}
      />

      <div className="container mx-auto px-6 py-12 max-w-6xl relative z-10">
        <BlogBreadcrumbs
          items={[
            { name: blogIndexLabel, href: blogIndexUrl },
            { name: view.name },
          ]}
        />

        <header className="mb-10 mt-4">
          <h1 className="text-4xl sm:text-5xl font-bold bg-gradient-to-r from-emerald-500 via-cyan-500 to-blue-500 bg-clip-text text-transparent mb-3">
            {view.name}
          </h1>
          <p className="text-lg text-text-secondary max-w-2xl">{view.description}</p>
        </header>

        {posts.length === 0 ? (
          <div className="text-center py-16 rounded-2xl border border-dashed border-border">
            <p className="text-text-muted">{emptyMsg}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {posts.map((post) => (
              <BlogPostCard key={post.id} post={post} locale={locale} />
            ))}
          </div>
        )}

        <CategoryJsonLd
          name={view.name}
          description={view.description}
          posts={posts}
          locale={locale}
          url={absoluteUrl(pillarUrl)}
        />
      </div>
    </ScreenLayout>
  );
}

function CategoryJsonLd({
  name,
  description,
  posts,
  locale,
  url,
}: {
  name: string;
  description: string;
  posts: { slug: string; category: BlogCategorySlug; title: string; publishedAt: string | null; excerpt: string | null }[];
  locale: BlogLocale;
  url: string;
}) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    description,
    url,
    inLanguage: locale === 'de' ? 'de-DE' : 'en-US',
    publisher: {
      '@type': 'Organization',
      name: 'Scribomate',
      url: SITE_URL,
    },
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: posts.slice(0, 20).map((p, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: `${SITE_URL}${buildBlogPostPath(p.category, p.slug, locale)}`,
        name: p.title,
      })),
    },
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}
