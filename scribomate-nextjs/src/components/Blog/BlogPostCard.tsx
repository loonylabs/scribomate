/**
 * Card component for blog post listings.
 *
 * Shows category badge as primary taxonomic signal (replaces tags on cards).
 * Tags remain in the model but are only rendered on the post-detail page.
 *
 * @since Blog CMS
 */

import NextImage from 'next/image';
import { Clock } from 'lucide-react';
import type { CmsBlogPostListItem } from '@/lib/types/cms-blog.types';
import {
  buildBlogPostPath,
  getBlogCategoryView,
} from '@/lib/config/blog-categories.config';
import { formatDate } from '@/lib/i18n/formatDate';
import { CacheAwareLink } from '@/components/pwa/CacheAwareLink';

interface Props {
  post: CmsBlogPostListItem;
  locale: 'de' | 'en';
}

export function BlogPostCard({ post, locale }: Props) {
  const formattedDate = formatDate(post.publishedAt, locale, 'long');

  const view = getBlogCategoryView(post.category, locale);
  const coverSrc = `/api/cms/blog-cover/${view.slug}/${post.slug}`;

  return (
    <CacheAwareLink
      href={buildBlogPostPath(post.category, post.slug, locale)}
      className="group flex flex-col rounded-2xl overflow-hidden bg-panel border border-border hover:border-primary/50 transition-colors"
    >
      <div className="relative">
        <div className="relative aspect-[1200/630] bg-surface">
          <NextImage
            src={coverSrc}
            alt={post.title}
            fill
            className="object-cover transition-transform group-hover:scale-105"
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
            unoptimized
          />
        </div>

        <span className="absolute top-3 left-3 text-xs font-medium px-2.5 py-1 rounded-full bg-panel/90 backdrop-blur-sm text-primary border border-border">
          {view.shortName}
        </span>
      </div>

      <div className="flex flex-col flex-1 p-5">
        <h2 className="text-lg font-bold text-text-primary mb-2 line-clamp-2 group-hover:text-primary transition-colors">
          {post.title}
        </h2>

        {post.excerpt && (
          <p className="text-sm text-text-secondary line-clamp-3 mb-3">
            {post.excerpt}
          </p>
        )}

        <div className="flex items-center gap-3 text-xs text-text-muted mt-auto pt-2">
          {formattedDate && <span>{formattedDate}</span>}
          {post.readingTimeMinutes != null && (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {post.readingTimeMinutes} min
            </span>
          )}
        </div>
      </div>
    </CacheAwareLink>
  );
}
