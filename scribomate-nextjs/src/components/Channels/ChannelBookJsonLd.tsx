/**
 * JSON-LD Schema component for channel book detail pages.
 * Renders a Book schema for search engine rich results.
 *
 * @since Story cms04: Public Channel Pages
 */

interface Props {
  title: string;
  description: string | null;
  url: string;
  language: string;
  createdAt: string;
  genre?: string;
  audience?: string;
  totalWordCount: number;
  sections: { name: string }[];
}

export function ChannelBookJsonLd({
  title,
  description,
  url,
  language,
  createdAt,
  genre,
  audience,
  totalWordCount,
  sections,
}: Props) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Book',
    name: title,
    description: description || `A story created with Scribomate.`,
    url,
    inLanguage: language === 'de' ? 'de-DE' : 'en-US',
    datePublished: createdAt,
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
    genre: genre || undefined,
    audience: audience
      ? { '@type': 'Audience', audienceType: audience }
      : undefined,
    numberOfPages: sections.length,
    wordCount: totalWordCount,
    hasPart: sections.map((section, index) => ({
      '@type': 'Chapter',
      name: section.name,
      position: index + 1,
    })),
  };

  const cleanSchema = JSON.parse(JSON.stringify(schema));

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(cleanSchema) }}
    />
  );
}
