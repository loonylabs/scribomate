/**
 * Article JSON-LD schema for blog post detail pages.
 *
 * @since Blog CMS
 */

interface Props {
  title: string;
  description: string | null;
  url: string;
  locale: 'de' | 'en';
  publishedAt: string | null;
  updatedAt: string;
  imageUrl?: string | null;
  keywords?: string[];
}

export function BlogArticleJsonLd({
  title,
  description,
  url,
  locale,
  publishedAt,
  updatedAt,
  imageUrl,
  keywords,
}: Props) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    description: description || undefined,
    url,
    inLanguage: locale === 'de' ? 'de-DE' : 'en-US',
    datePublished: publishedAt || undefined,
    dateModified: updatedAt,
    image: imageUrl || undefined,
    keywords: keywords && keywords.length > 0 ? keywords.join(', ') : undefined,
    author: {
      '@type': 'Organization',
      name: 'Scribomate',
      url: 'https://scribomate.ai',
    },
    publisher: {
      '@type': 'Organization',
      name: 'Scribomate',
      url: 'https://scribomate.ai',
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}
