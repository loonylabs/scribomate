/**
 * /blog/[category]/[slug] (DE) and /en/blog/[category]/[slug] (EN) — public
 * blog post detail page.
 *
 * Locale resolution: comes from the URL `[locale]` segment (Phase 6.1 removed
 * the slug-only resolution hack). The category-slug must match the URL-locale
 * (DE-slug under EN-prefix → 404 / canonical-redirect).
 *
 * @since Blog Category Architecture
 * @updated i18n: Locale comes from URL `[locale]` segment.
 */

import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import NextImage from 'next/image';
import { Clock, Calendar } from 'lucide-react';
import { getAdminClient } from '@/lib/supabase/admin';
import { CmsBlogRepository } from '@/repositories/cms-blog.repository';
import { logger } from '@/lib/logging';
import { BlogContentRenderer } from '@/components/Blog/BlogContentRenderer';
import { BlogArticleJsonLd } from '@/components/Blog/BlogArticleJsonLd';
import { BlogBreadcrumbs } from '@/components/Blog/BlogBreadcrumbs';
import { BreadcrumbJsonLd } from '@/components/seo/BreadcrumbJsonLd';
import { TrialCTA } from '@/components/Blog/TrialCTA';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import {
  buildBlogPostPath,
  getBlogCategoryView,
  getCategoryByUrlSlugAndLocale,
  type BlogCategorySlug,
} from '@/lib/config/blog-categories.config';
import type { CmsBlogPost, BlogLocale } from '@/lib/types/cms-blog.types';
import { isValidLocale, localizedHref } from '@/lib/i18n/locale';
import { formatDate } from '@/lib/i18n/formatDate';
import { absoluteUrl, ogLocale, SITE_URL } from '@/lib/seo/hreflang';

export const revalidate = 300;

interface Props {
  params: Promise<{ locale: string; category: string; slug: string }>;
}

export async function generateStaticParams(): Promise<{ category: string; slug: string }[]> {
  try {
    const adminClient = getAdminClient();
    const repo = new CmsBlogRepository(adminClient);
    const slugs = await repo.loadPublishedSlugs();
    const params: { category: string; slug: string }[] = [];
    const seen = new Set<string>();
    for (const s of slugs) {
      const view = getBlogCategoryView(s.category as BlogCategorySlug, s.locale);
      const key = `${view.slug}/${s.slug}`;
      if (!seen.has(key)) {
        seen.add(key);
        params.push({ category: view.slug, slug: s.slug });
      }
    }
    return params;
  } catch (error) {
    logger.error('[Blog] generateStaticParams failed — posts will render on-demand', {
      context: 'app/blog/[category]/[slug].generateStaticParams',
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, category: urlCategorySlug, slug } = await params;
  if (!isValidLocale(rawLocale)) return { title: 'Nicht gefunden | Scribomate' };

  const category = getCategoryByUrlSlugAndLocale(urlCategorySlug, rawLocale);
  if (!category) return { title: 'Nicht gefunden | Scribomate' };

  const locale: BlogLocale = rawLocale;
  const adminClient = getAdminClient();
  const repo = new CmsBlogRepository(adminClient);
  const post = await repo.loadBySlug(slug, locale);
  if (!post || post.category !== category.id) {
    return { title: 'Nicht gefunden | Scribomate' };
  }

  const group = await repo.loadByTranslationGroup(post.translationGroupId);
  const url = absoluteUrl(buildBlogPostPath(post.category, post.slug, post.locale));
  const categorySlug = category.slugByLocale[post.locale];
  const coverImageUrl = absoluteUrl(`/api/cms/blog-cover/${categorySlug}/${post.slug}`);
  const title = post.seoTitle || post.title;
  const description = post.seoDescription || post.excerpt || `${post.title} — Scribomate Blog.`;

  // hreflang: every published locale variant in the translation group, with
  // locale-correct category slug AND locale-prefix.
  const languages: Record<string, string> = {};
  for (const variant of group) {
    const code = variant.locale;
    languages[code] = absoluteUrl(buildBlogPostPath(variant.category, variant.slug, variant.locale));
  }
  languages['x-default'] = languages.de || url;

  return {
    title: `${title} | Scribomate Blog`,
    description,
    keywords: post.seoKeywords ?? undefined,
    alternates: {
      canonical: url,
      languages,
    },
    openGraph: {
      title,
      description,
      type: 'article',
      url,
      siteName: 'Scribomate',
      locale: ogLocale(post.locale),
      publishedTime: post.publishedAt || undefined,
      modifiedTime: post.updatedAt,
      tags: post.tags,
      images: [
        {
          url: coverImageUrl,
          width: 1200,
          height: 630,
          alt: post.title,
        },
      ],
    },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { locale: rawLocale, category: urlCategorySlug, slug } = await params;
  if (!isValidLocale(rawLocale)) notFound();

  // URL-Locale and slug-Locale must match (DE-slug under /en/ → 404).
  const category = getCategoryByUrlSlugAndLocale(urlCategorySlug, rawLocale);
  if (!category) notFound();

  const locale: BlogLocale = rawLocale;
  const adminClient = getAdminClient();
  const repo = new CmsBlogRepository(adminClient);
  const post: CmsBlogPost | null = await repo.loadBySlug(slug, locale);
  if (!post) notFound();

  // Category-mismatch → redirect to canonical URL (locale-correct, locale-prefixed).
  if (post.category !== category.id) {
    permanentRedirect(buildBlogPostPath(post.category, post.slug, post.locale));
  }

  const view = getBlogCategoryView(post.category, post.locale);
  const postUrl = absoluteUrl(buildBlogPostPath(post.category, post.slug, post.locale));
  const coverSrc = `/api/cms/blog-cover/${view.slug}/${post.slug}`;
  const coverAbsoluteUrl = absoluteUrl(coverSrc);
  const blogLabel = locale === 'de' ? 'Blog' : 'Blog';
  const tagsLabel = locale === 'de' ? 'Tags:' : 'Tags:';
  const formattedDate = formatDate(post.publishedAt, locale, 'long');

  const blogIndexHref = localizedHref('/blog', locale);
  const pillarHref = localizedHref(`/blog/${view.slug}`, locale);

  return (
    <ScreenLayout>
      <BreadcrumbJsonLd
        items={[
          { name: 'Scribomate', url: SITE_URL },
          { name: blogLabel, url: absoluteUrl(blogIndexHref) },
          { name: view.name, url: absoluteUrl(pillarHref) },
          { name: post.title, url: postUrl },
        ]}
      />
      <BlogArticleJsonLd
        title={post.title}
        description={post.seoDescription || post.excerpt}
        url={postUrl}
        locale={post.locale}
        publishedAt={post.publishedAt}
        updatedAt={post.updatedAt}
        imageUrl={coverAbsoluteUrl}
        keywords={post.seoKeywords ?? post.tags}
      />

      <article className="container mx-auto px-6 py-12 max-w-3xl relative z-10">
        <BlogBreadcrumbs
          items={[
            { name: blogLabel, href: blogIndexHref },
            { name: view.name, href: pillarHref },
            { name: post.title },
          ]}
        />

        <div className="mt-4 mb-4">
          <a
            href={pillarHref}
            className="inline-block text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
          >
            {view.name}
          </a>
        </div>

        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-text-primary mb-4 leading-tight">
          {post.title}
        </h1>

        {post.excerpt && (
          <p className="text-lg text-text-secondary mb-6">{post.excerpt}</p>
        )}

        <div className="flex items-center gap-4 text-sm text-text-muted mb-8 pb-8 border-b border-border">
          {formattedDate && (
            <span className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4" />
              {formattedDate}
            </span>
          )}
          {post.readingTimeMinutes != null && (
            <span className="flex items-center gap-1.5">
              <Clock className="w-4 h-4" />
              {post.readingTimeMinutes} min
            </span>
          )}
        </div>

        <div className="relative aspect-[1200/630] mb-8 rounded-2xl overflow-hidden">
          <NextImage
            src={coverSrc}
            alt={post.title}
            fill
            className="object-cover"
            sizes="(max-width: 768px) 100vw, 768px"
            priority
            unoptimized
          />
        </div>

        <BlogContentRenderer content={post.content} />

        {post.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-12 pt-6 border-t border-border">
            <span className="text-xs text-text-muted self-center mr-1">{tagsLabel}</span>
            {post.tags.map((tag) => (
              <span
                key={tag}
                className="text-xs px-2 py-0.5 rounded-full bg-highlight text-text-muted"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {post.showCta && (
          <TrialCTA
            locale={post.locale}
            currentPath={buildBlogPostPath(post.category, post.slug, post.locale)}
          />
        )}
      </article>
    </ScreenLayout>
  );
}
