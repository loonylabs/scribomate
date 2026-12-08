/**
 * /channels/[channel]/[slug] — book detail page (SEO-optimized description).
 * Server component that loads book metadata from DB.
 * No section content is rendered — this is a summary/discovery page.
 *
 * @since Story cms04: Public Channel Pages
 * @updated Featured Book Preview: Redesigned to SEO description page
 * @updated i18n: Locale-prefix routing
 */

import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getAdminClient } from '@/lib/supabase/admin';
import { extractBookMetadata } from '@/lib/utils/bookMetadata';
import { ChannelBookDetailClient } from '@/components/Channels/ChannelBookDetailClient';
import { ChannelBookJsonLd } from '@/components/Channels/ChannelBookJsonLd';
import { BreadcrumbJsonLd } from '@/components/seo/BreadcrumbJsonLd';
import { isValidLocale } from '@/lib/i18n/locale';
import { absoluteUrl, buildAlternates, ogLocale } from '@/lib/seo/hreflang';
import { OfflineFallbackServer } from '@/components/pwa/OfflineFallback';
import { getServerT } from '@/lib/i18n/server';

interface Props {
  params: Promise<{ locale: string; channel: string; slug: string }>;
}

class ConnectionError extends Error {}

async function getChannelBook(channelName: string, slug: string) {
  const adminClient = getAdminClient();

  let data: Record<string, unknown> | null;
  try {
    const result = await adminClient
      .from('cms_channel_books')
      .select(`
        id, locale, slug, seo_description, seo_keywords, platform_links, is_featured, public_cover_url,
        channel:cms_channels!inner (
          id, name, emoji, accent_color, title_key, description_key, is_active
        ),
        book:cnt_books!inner (
          id, title, book_data, created_at,
          cnt_book_sections (id)
        )
      `)
      .eq('slug', slug)
      .single();
    if (result.error) {
      // PostgREST returns PGRST116 for "no rows" — that's a legitimate 404,
      // not a connection error. Anything else (network, timeout) → offline.
      if (result.error.code === 'PGRST116') return null;
      throw new ConnectionError(result.error.message);
    }
    data = result.data as Record<string, unknown> | null;
  } catch (err) {
    if (err instanceof ConnectionError) throw err;
    throw new ConnectionError(String(err));
  }

  if (!data) return null;

  const channel = (data as Record<string, unknown>).channel as Record<string, unknown>;
  if (channel.name !== channelName || !channel.is_active) return null;

  return data;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: rawLocale, channel, slug } = await params;
  if (!isValidLocale(rawLocale)) return { title: 'Not Found | Scribomate' };

  const data = await getChannelBook(channel, slug);
  if (!data) return { title: 'Not Found | Scribomate' };

  const book = (data as Record<string, unknown>).book as Record<string, unknown>;
  const bookTitle = book.title as string;
  const channelObj = (data as Record<string, unknown>).channel as Record<string, unknown>;
  const channelEmoji = channelObj.emoji as string;

  const title = `${bookTitle} ${channelEmoji} | Channels`;
  const enDescription =
    (data.seo_description as string | null) ||
    `${bookTitle} - AI-generated audio story on Scribomate Channels.`;
  const deDescription = `${bookTitle} - KI-generierte Audio-Geschichte auf Scribomate.`;
  const keywords = (data.seo_keywords as string[] | null) || undefined;
  const coverUrl = (data.public_cover_url as string | null) || null;

  const alternates = buildAlternates({
    pathDe: `/channels/${channel}/${slug}`,
    pathEn: `/en/channels/${channel}/${slug}`,
    currentLocale: rawLocale,
  });

  return {
    title,
    description: rawLocale === 'de' ? deDescription : enDescription,
    keywords,
    openGraph: {
      title: bookTitle,
      description: rawLocale === 'de' ? deDescription : enDescription,
      type: 'article',
      url: alternates.canonical,
      siteName: 'Scribomate',
      publishedTime: book.created_at as string,
      locale: ogLocale(rawLocale),
      ...(coverUrl && {
        images: [
          {
            url: coverUrl,
            width: 1200,
            height: 630,
            alt: bookTitle,
          },
        ],
      }),
    },
    alternates,
  };
}

export default async function ChannelBookPage({ params }: Props) {
  const { locale: rawLocale, channel, slug } = await params;
  if (!isValidLocale(rawLocale)) notFound();

  let data;
  try {
    data = await getChannelBook(channel, slug);
  } catch {
    const t = await getServerT(rawLocale);
    const backHref = rawLocale === 'en' ? '/en/channels' : '/channels';
    return (
      <OfflineFallbackServer
        title={t('pwa.offline.fallback.title', 'Not available offline')}
        body={t('pwa.offline.fallback.body', 'This page requires an internet connection.')}
        backLabel={t('pwa.offline.fallback.back', 'Back')}
        backHref={backHref}
      />
    );
  }
  if (!data) notFound();

  const channelObj = (data as Record<string, unknown>).channel as Record<string, unknown>;
  const book = (data as Record<string, unknown>).book as Record<string, unknown>;
  const sections = (book.cnt_book_sections || []) as { id: string }[];

  const bookData = book.book_data as Record<string, unknown> | null;
  const metadata = extractBookMetadata(bookData);
  const bookInfo = (bookData?.book ?? {}) as Record<string, unknown>;
  const genre = (bookInfo.genre as { name?: string } | undefined)?.name;
  const audience = (bookInfo.audience as { name?: string } | undefined)?.name;
  const nativeLanguage = metadata.language || 'de';

  const bookTitle = book.title as string;
  const platformLinks = data.platform_links as Record<string, string>;
  const seoKeywords = (data.seo_keywords as string[] | null) || null;

  const channelName = channelObj.name as string;
  const channelTitle = channelName.charAt(0).toUpperCase() + channelName.slice(1);
  const breadcrumbBaseUrl = rawLocale === 'de' ? '' : '/en';

  return (
    <>
      <BreadcrumbJsonLd
        items={[
          { name: 'Scribomate', url: absoluteUrl('/') },
          { name: 'Channels', url: absoluteUrl(`${breadcrumbBaseUrl}/channels`) },
          {
            name: channelTitle,
            url: absoluteUrl(`${breadcrumbBaseUrl}/channels/${channel}`),
          },
          {
            name: bookTitle,
            url: absoluteUrl(`${breadcrumbBaseUrl}/channels/${channel}/${slug}`),
          },
        ]}
      />
      <ChannelBookJsonLd
        title={bookTitle}
        description={data.seo_description as string}
        url={absoluteUrl(`${breadcrumbBaseUrl}/channels/${channel}/${slug}`)}
        language={data.locale as string}
        createdAt={book.created_at as string}
        genre={genre}
        audience={audience}
        totalWordCount={0}
        sections={[]}
      />
      <ChannelBookDetailClient
        channelName={channelObj.name as string}
        channelEmoji={channelObj.emoji as string}
        channelTitleKey={channelObj.title_key as string}
        bookTitle={bookTitle}
        seoDescription={data.seo_description as string}
        seoKeywords={seoKeywords}
        locale={data.locale as string}
        nativeLanguage={nativeLanguage}
        platformLinks={platformLinks}
        genre={genre}
        audience={audience}
        sectionCount={sections.length}
      />
    </>
  );
}
